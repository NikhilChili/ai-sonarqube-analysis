import type { GithubTokenStatus } from '@/shared';
import { GithubTokenRequiredException } from '@/server/auth/github-token.verifier';
import { currentGithubToken, currentSession } from '@/server/auth/request-context';
import { apiRoute } from '@/server/http/route';

/**
 * Confirms the `X-GitHub-Token` header holds a valid token of the signed-in user. `apiRoute` has
 * already verified any provided token; reaching the handler without one means none was sent.
 */
export const GET = apiRoute({}, (): GithubTokenStatus => {
  if (!currentGithubToken()) throw new GithubTokenRequiredException();
  return { valid: true, login: currentSession()!.login };
});
