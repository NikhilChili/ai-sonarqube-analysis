import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { AuthError, AuthSessionResponse } from '@/shared';
import { services } from '../services';
import { SignInError } from './auth.service';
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

/** Who is signed in. Always 200 so the sign-in page can also learn whether sign-in is set up. */
export function sessionInfo(): AuthSessionResponse {
  const { auth } = services();
  const session = currentSession();
  return {
    configured: auth.isConfigured,
    allowedOrg: auth.allowedOrg,
    allowedEmailDomain: auth.allowedEmailDomain,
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
export function startLogin(): Response {
  const { auth } = services();
  if (!auth.isConfigured) return failRedirect('not_configured');
  const state = randomBytes(32).toString('hex');
  return redirect(auth.authorizeUrl(state), [
    serializeCookie(STATE_COOKIE, state, {
      maxAgeSeconds: STATE_TTL_SECONDS,
      path: STATE_COOKIE_PATH,
      secure: auth.secureCookies,
    }),
  ]);
}

/** GitHub redirects back here with `code` and `state` (or `error`). */
export async function finishLogin(request: Request): Promise<Response> {
  const { auth } = services();
  const query = new URL(request.url).searchParams;
  const param = (name: string) => {
    const values = query.getAll(name);
    return values.length === 1 ? values[0] : undefined;
  };
  const code = param('code');
  const state = param('state');
  const error = param('error');

  const expected = readCookie(request.headers.get('cookie') ?? undefined, STATE_COOKIE);
  const clearState = serializeCookie(STATE_COOKIE, '', {
    maxAgeSeconds: 0,
    path: STATE_COOKIE_PATH,
    secure: auth.secureCookies,
  });

  // CSRF protection: the state must match the one this browser started the flow with.
  if (!expected || state === undefined || !sameString(expected, state)) {
    return failRedirect('state', [clearState]);
  }
  if (error === 'access_denied') return failRedirect('denied', [clearState]);
  if (!code || code.length > 200) return failRedirect('failed', [clearState]);

  try {
    const session = await auth.signIn(code);
    return redirect(`${auth.appUrl}/`, [
      clearState,
      serializeCookie(SESSION_COOKIE, encodeSession(session, auth.sessionSecret), {
        maxAgeSeconds: SESSION_TTL_SECONDS,
        secure: auth.secureCookies,
      }),
    ]);
  } catch (err) {
    return failRedirect(err instanceof SignInError ? err.reason : 'failed', [clearState]);
  }
}

/** Signs out by clearing the session cookie. */
export function logout(): Response {
  const { auth } = services();
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  headers.append(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, '', { maxAgeSeconds: 0, secure: auth.secureCookies }),
  );
  return new Response(null, { status: 204, headers });
}

function failRedirect(reason: AuthError, cookies: string[] = []): Response {
  return redirect(`${services().auth.appUrl}/sign-in?error=${reason}`, cookies);
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
