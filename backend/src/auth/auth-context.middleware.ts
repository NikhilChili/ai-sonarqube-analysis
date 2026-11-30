import { Injectable, type NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.validation';
import { GITHUB_TOKEN_HEADER, requestContext } from './request-context';
import { decodeSession, SESSION_COOKIE, readCookie } from './session';

const MAX_TOKEN_LENGTH = 255;

/** Decodes the session cookie and runs the rest of the request inside its context. */
@Injectable()
export class AuthContextMiddleware implements NestMiddleware {
  constructor(private readonly config: ConfigService<Env, true>) {}

  use(req: Request, _res: Response, next: NextFunction) {
    const secret = this.config.get('SESSION_SECRET', { infer: true });
    const session = secret
      ? decodeSession(readCookie(req.headers.cookie, SESSION_COOKIE), secret)
      : null;
    const header = req.headers[GITHUB_TOKEN_HEADER];
    const provided = typeof header === 'string' ? header.trim() : '';
    requestContext.run(
      {
        session,
        providedGithubToken:
          provided && provided.length <= MAX_TOKEN_LENGTH && /^[\x21-\x7e]+$/.test(provided)
            ? provided
            : null,
        githubToken: null,
      },
      next,
    );
  }
}
