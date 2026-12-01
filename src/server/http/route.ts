import type { z } from 'zod';
import { GITHUB_TOKEN_HEADER, requestContext } from '../auth/request-context';
import { decodeSession, readCookie, SESSION_COOKIE } from '../auth/session';
import { services } from '../services';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  UnauthorizedException,
} from './errors';
import { Logger } from './logger';

const MAX_TOKEN_LENGTH = 255;
const MAX_BODY_BYTES = 100 * 1024;
const logger = new Logger('ApiRoute');

interface RouteOptions<S extends z.ZodType | undefined> {
  /** Reachable without signing in. Every other route requires a session. */
  public?: boolean;
  /** Zod schema for the JSON body; responds 400 with the schema's messages on failure. */
  body?: S;
  /** Status for a successful JSON response (default 200). */
  status?: number;
}

interface RouteContext<B> {
  request: Request;
  body: B;
}

type Body<S> = S extends z.ZodType ? z.output<S> : undefined;

/**
 * Wraps a Next.js Route Handler with the app's request pipeline:
 * 1. decode the session cookie and the `X-GitHub-Token` header into the per-request context;
 * 2. require sign-in (unless `public`) and verify that a supplied GitHub token belongs to the user;
 * 3. validate the JSON body;
 * 4. run the handler and send its result as JSON (or a `Response` returned as-is);
 * 5. turn thrown `HttpException`s into JSON error responses, and anything else into a generic 500.
 */
export function apiRoute<S extends z.ZodType | undefined = undefined>(
  options: RouteOptions<S>,
  handler: (context: RouteContext<Body<S>>) => unknown,
): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      const { config, verifier } = services();
      const secret = config.get('SESSION_SECRET');
      const session = secret
        ? decodeSession(
            readCookie(request.headers.get('cookie') ?? undefined, SESSION_COOKIE),
            secret,
          )
        : null;
      const provided = request.headers.get(GITHUB_TOKEN_HEADER)?.trim() ?? '';
      const store = {
        session,
        providedGithubToken:
          provided && provided.length <= MAX_TOKEN_LENGTH && /^[\x21-\x7e]+$/.test(provided)
            ? provided
            : null,
        githubToken: null as string | null,
      };

      return await requestContext.run(store, async () => {
        if (!options.public) {
          if (!store.session) throw new UnauthorizedException('Sign in with GitHub to continue.');
          if (store.providedGithubToken) {
            await verifier.verify(store.providedGithubToken, store.session.login);
            store.githubToken = store.providedGithubToken;
          }
        }

        const body = (
          options.body ? parseBody(options.body, await readJson(request)) : undefined
        ) as Body<S>;
        const result = await handler({ request, body });
        if (result instanceof Response) return result;
        return Response.json(result, { status: options.status ?? HttpStatus.OK });
      });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Reads a JSON body. Anything that is not `application/json` is treated as an empty object. */
async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get('content-type') ?? '';
  if (!/^application\/(.+\+)?json\b/i.test(type)) return {};
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
    throw new PayloadTooLargeException('Request body is too large.');
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequestException('Request body is not valid JSON.');
  }
}

function parseBody<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException(result.error.issues.map((issue) => issue.message).join(' '));
  }
  return result.data;
}

function errorResponse(error: unknown): Response {
  if (error instanceof HttpException) {
    return Response.json(error.toJSON(), { status: error.getStatus() });
  }
  // Never echo unexpected errors (they may contain upstream details) – log them instead.
  logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  return Response.json(
    { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' },
    { status: HttpStatus.INTERNAL_SERVER_ERROR },
  );
}
