import { Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthError, AuthSessionResponse } from '@ai-sonar/shared';
import { AuthService, SignInError } from './auth.service';
import { Public } from './public.decorator';
import { currentSession } from './request-context';
import {
  encodeSession,
  readCookie,
  serializeCookie,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  STATE_COOKIE,
  STATE_TTL_SECONDS,
} from './session';

const STATE_COOKIE_PATH = '/api/auth';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Who is signed in. Always 200 so the sign-in page can also learn whether sign-in is set up. */
  @Get('session')
  session(): AuthSessionResponse {
    const session = currentSession();
    return {
      configured: this.auth.isConfigured,
      allowedOrg: this.auth.allowedOrg,
      allowedEmailDomain: this.auth.allowedEmailDomain,
      user: session
        ? {
            login: session.login,
            name: session.name,
            email: session.email,
            avatarUrl: session.avatarUrl,
          }
        : null,
    };
  }

  /** Starts the OAuth flow: remembers a random `state` in a short-lived cookie, then redirects. */
  @Get('github/login')
  login(@Res() res: Response) {
    if (!this.auth.isConfigured) return this.failRedirect(res, 'not_configured');
    const state = randomBytes(32).toString('hex');
    res.setHeader(
      'Set-Cookie',
      serializeCookie(STATE_COOKIE, state, {
        maxAgeSeconds: STATE_TTL_SECONDS,
        path: STATE_COOKIE_PATH,
        secure: this.auth.secureCookies,
      }),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, this.auth.authorizeUrl(state));
  }

  @Get('github/callback')
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    if (!this.auth.isConfigured) return this.failRedirect(res, 'not_configured');
    const expected = readCookie(req.headers.cookie, STATE_COOKIE);
    const clearState = serializeCookie(STATE_COOKIE, '', {
      maxAgeSeconds: 0,
      path: STATE_COOKIE_PATH,
      secure: this.auth.secureCookies,
    });

    // CSRF protection: the state must match the one this browser started the flow with.
    if (!expected || typeof state !== 'string' || !sameString(expected, state)) {
      return this.failRedirect(res, 'state', [clearState]);
    }
    if (error === 'access_denied') return this.failRedirect(res, 'denied', [clearState]);
    if (typeof code !== 'string' || !code || code.length > 200) {
      return this.failRedirect(res, 'failed', [clearState]);
    }

    try {
      const session = await this.auth.signIn(code);
      res.setHeader('Set-Cookie', [
        clearState,
        serializeCookie(SESSION_COOKIE, encodeSession(session, this.auth.sessionSecret), {
          maxAgeSeconds: SESSION_TTL_SECONDS,
          secure: this.auth.secureCookies,
        }),
      ]);
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, `${this.auth.appUrl}/`);
    } catch (err) {
      this.failRedirect(res, err instanceof SignInError ? err.reason : 'failed', [clearState]);
    }
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.setHeader(
      'Set-Cookie',
      serializeCookie(SESSION_COOKIE, '', { maxAgeSeconds: 0, secure: this.auth.secureCookies }),
    );
  }

  private failRedirect(res: Response, reason: AuthError, cookies: string[] = []) {
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, `${this.auth.appUrl}/sign-in?error=${reason}`);
  }
}

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
