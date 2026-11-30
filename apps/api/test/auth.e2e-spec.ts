import { sessionCookie } from './auth';
import { ForbiddenException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { AuthSessionResponse } from '@ai-sonar/shared';
import { AppModule } from '../src/app.module';
import { AuthService, SignInError } from '../src/auth/auth.service';
import { SESSION_COOKIE, STATE_COOKIE } from '../src/auth/session';
import { GithubTokenVerifier } from '../src/auth/github-token.verifier';
import { GithubService } from '../src/github/github.service';

const cookiesOf = (res: request.Response): string[] => {
  const header = res.headers['set-cookie'] as string | string[] | undefined;
  return header === undefined ? [] : Array.isArray(header) ? header : [header];
};
const cookieValue = (cookies: string[], name: string) =>
  cookies
    .find((c) => c.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let auth: AuthService;
  const getPullRequest = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GithubService)
      .useValue({ getPullRequest })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    auth = app.get(AuthService);
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => jest.restoreAllMocks());

  const server = () => app.getHttpServer();
  const prBody = { url: 'https://github.com/org/web/pull/7' };

  describe('protected routes', () => {
    it('reject requests without a session', async () => {
      await request(server()).post('/api/github/pull-request').send(prBody).expect(401);
      expect(getPullRequest).not.toHaveBeenCalled();
    });

    it.each([
      ['a tampered cookie', `${SESSION_COOKIE}=${'A'.repeat(80)}`],
      ['an expired session', sessionCookie({ exp: Math.floor(Date.now() / 1000) - 1 })],
    ])('reject %s', async (_label, cookie) => {
      await request(server())
        .post('/api/github/pull-request')
        .set('Cookie', cookie)
        .send(prBody)
        .expect(401);
    });

    it('allow a valid session', async () => {
      getPullRequest.mockResolvedValue({ pullRequest: {}, files: [], filesTruncated: false });
      await request(server())
        .post('/api/github/pull-request')
        .set('Cookie', sessionCookie())
        .send(prBody)
        .expect(200);
    });

    it('keep the health check public', async () => {
      await request(server()).get('/api/health').expect(200);
    });
  });

  describe('GET /api/auth/github-token', () => {
    const check = (token?: string) => {
      const req = request(server()).get('/api/auth/github-token').set('Cookie', sessionCookie());
      return token ? req.set('X-GitHub-Token', token) : req;
    };

    it('asks for a token when none is sent (428)', async () => {
      const res = await check().expect(428);
      expect(res.body).toMatchObject({ code: 'github_token_required' });
    });

    it("accepts the signed-in user's own token", async () => {
      const verify = jest.spyOn(app.get(GithubTokenVerifier), 'verify').mockResolvedValue();
      await check('ghp_mine').expect(200, { valid: true, login: 'octocat' });
      expect(verify).toHaveBeenCalledWith('ghp_mine', 'octocat');
    });

    it("rejects someone else's token", async () => {
      jest
        .spyOn(app.get(GithubTokenVerifier), 'verify')
        .mockRejectedValue(new ForbiddenException('not yours'));
      await check('ghp_theirs').expect(403);
    });

    it('requires sign-in even with a token', async () => {
      await request(server())
        .get('/api/auth/github-token')
        .set('X-GitHub-Token', 'ghp_mine')
        .expect(401);
    });

    it('asks for a token before any GitHub call (428)', async () => {
      const real = await Test.createTestingModule({ imports: [AppModule] }).compile();
      const realApp = real.createNestApplication<INestApplication<App>>();
      realApp.setGlobalPrefix('api');
      await realApp.init();
      try {
        await request(realApp.getHttpServer())
          .post('/api/github/pull-request')
          .set('Cookie', sessionCookie())
          .send(prBody)
          .expect(428);
      } finally {
        await realApp.close();
      }
    });
  });

  describe('GET /api/auth/session', () => {
    it('reports configuration and no user when signed out', async () => {
      const res = await request(server()).get('/api/auth/session').expect(200);
      expect(res.body).toEqual<AuthSessionResponse>({
        configured: true,
        allowedOrg: 'test-org',
        allowedEmailDomain: 'example.com',
        user: null,
      });
    });

    it('returns the signed-in user', async () => {
      const res = await request(server())
        .get('/api/auth/session')
        .set('Cookie', sessionCookie())
        .expect(200);
      const body = res.body as AuthSessionResponse;
      expect(body.user).toEqual({
        login: 'octocat',
        name: 'The Octocat',
        email: 'octocat@example.com',
        avatarUrl: null,
      });
    });
  });

  describe('OAuth flow', () => {
    it('redirects to GitHub with a state stored in an httpOnly cookie', async () => {
      const res = await request(server()).get('/api/auth/github/login').expect(302);
      const location = new URL(res.headers.location);
      expect(location.origin + location.pathname).toBe('https://github.com/login/oauth/authorize');
      expect(location.searchParams.get('client_id')).toBe('test-client-id');
      expect(location.searchParams.get('redirect_uri')).toBe(
        'http://localhost:3001/api/auth/github/callback',
      );
      // Identity only: repository access uses the user's own GitHub token.
      expect(location.searchParams.get('scope')).toBe('read:org user:email');
      const cookies = cookiesOf(res);
      expect(cookieValue(cookies, STATE_COOKIE)).toBe(location.searchParams.get('state'));
      expect(cookies[0]).toMatch(/HttpOnly/);
      expect(cookies[0]).toMatch(/SameSite=Lax/);
    });

    it('rejects a callback whose state does not match', async () => {
      const signIn = jest.spyOn(auth, 'signIn');
      const res = await request(server())
        .get('/api/auth/github/callback?code=abc&state=forged')
        .set('Cookie', `${STATE_COOKIE}=expected`)
        .expect(302);
      expect(res.headers.location).toBe('http://localhost:3001/sign-in?error=state');
      expect(signIn).not.toHaveBeenCalled();
    });

    it('signs in and issues a session cookie that unlocks the API', async () => {
      const signIn = jest.spyOn(auth, 'signIn').mockResolvedValue({
        login: 'octocat',
        name: null,
        email: 'octocat@example.com',
        avatarUrl: null,
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      const res = await request(server())
        .get('/api/auth/github/callback?code=abc&state=s1')
        .set('Cookie', `${STATE_COOKIE}=s1`)
        .expect(302);
      expect(res.headers.location).toBe('http://localhost:3001/');
      expect(signIn).toHaveBeenCalledWith('abc');

      const session = cookieValue(cookiesOf(res), SESSION_COOKIE);
      expect(session).toBeTruthy();
      const me = await request(server())
        .get('/api/auth/session')
        .set('Cookie', `${SESSION_COOKIE}=${session}`)
        .expect(200);
      expect((me.body as AuthSessionResponse).user?.login).toBe('octocat');
    });

    it.each(['not_member', 'email_domain', 'org_restricted'] as const)(
      'redirects to the sign-in page with error=%s',
      async (reason) => {
        jest.spyOn(auth, 'signIn').mockRejectedValue(new SignInError(reason));
        const res = await request(server())
          .get('/api/auth/github/callback?code=abc&state=s1')
          .set('Cookie', `${STATE_COOKIE}=s1`)
          .expect(302);
        expect(res.headers.location).toBe(`http://localhost:3001/sign-in?error=${reason}`);
        expect(cookieValue(cookiesOf(res), SESSION_COOKIE)).toBeUndefined();
      },
    );

    it('signs out by clearing the session cookie', async () => {
      const res = await request(server())
        .post('/api/auth/logout')
        .set('Cookie', sessionCookie())
        .expect(204);
      expect(cookiesOf(res).find((c) => c.startsWith(`${SESSION_COOKIE}=`))).toMatch(/Max-Age=0/);
    });
  });
});
