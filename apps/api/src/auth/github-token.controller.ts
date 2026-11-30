import { Controller, Get } from '@nestjs/common';
import type { GithubTokenStatus } from '@ai-sonar/shared';
import { GithubTokenRequiredException } from './github-token.verifier';
import { currentGithubToken, currentSession } from './request-context';

/** Requires sign-in (not `@Public`): the token is checked against the signed-in user. */
@Controller('auth/github-token')
export class GithubTokenController {
  /** Confirms the `X-GitHub-Token` header holds a valid token of the signed-in user. */
  @Get()
  check(): GithubTokenStatus {
    // AuthGuard has already verified any provided token; reaching here without one means none.
    if (!currentGithubToken()) throw new GithubTokenRequiredException();
    return { valid: true, login: currentSession()!.login };
  }
}
