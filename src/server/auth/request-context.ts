import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import type { Session } from './session';

/** Header carrying the user's own GitHub token (kept in their browser's localStorage). */
export const GITHUB_TOKEN_HEADER = 'x-github-token';

interface RequestContext {
  session: Session | null;
  /** Token from the request header, not yet verified. */
  providedGithubToken: string | null;
  /** Set by `AuthGuard` once the token is verified to belong to the signed-in user. */
  githubToken: string | null;
}

/**
 * Per-request context, set by `AuthContextMiddleware`. Lets deep services (the GitHub client,
 * caches) act on behalf of the signed-in user without threading credentials through every call.
 */
export const requestContext = new AsyncLocalStorage<RequestContext>();

export function currentSession(): Session | null {
  return requestContext.getStore()?.session ?? null;
}

/** The signed-in user's verified GitHub token for this request, if any. */
export function currentGithubToken(): string | null {
  return requestContext.getStore()?.githubToken ?? null;
}

export const tokenFingerprint = (token: string) =>
  createHash('sha256').update(token).digest('hex').slice(0, 16);

/**
 * Prefix for per-user cache keys. Cached GitHub-derived data must never be served to a user (or a
 * token) that could not have fetched it.
 */
export function userCacheScope(): string {
  const login = currentSession()?.login.toLowerCase() ?? '';
  const token = currentGithubToken();
  return `${login}:${token ? tokenFingerprint(token) : ''}|`;
}
