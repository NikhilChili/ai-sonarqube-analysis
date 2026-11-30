import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GithubTokenVerifier } from './github-token.verifier';
import { IS_PUBLIC } from './public.decorator';
import { requestContext } from './request-context';

/**
 * Global guard: every route requires a signed-in user unless marked `@Public()`. A GitHub token
 * sent with the request is only used after it is verified to belong to that user.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: GithubTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const store = requestContext.getStore();
    if (!store?.session) throw new UnauthorizedException('Sign in with GitHub to continue.');
    if (store.providedGithubToken) {
      await this.verifier.verify(store.providedGithubToken, store.session.login);
      store.githubToken = store.providedGithubToken;
    }
    return true;
  }
}
