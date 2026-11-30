import type { ConfigService } from '@nestjs/config';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import type { Env } from '../config/env.validation';
import { AuthService, SignInError } from './auth.service';
import { decodeSession, encodeSession } from './session';

const env: Record<string, unknown> = {
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'secret',
  SESSION_SECRET: 's'.repeat(32),
  APP_URL: 'http://localhost:3001',
  GITHUB_ALLOWED_ORG: '1F-P2P',
  ALLOWED_EMAIL_DOMAIN: '1financep2p.com',
};

const httpError = (status: number) =>
  new AxiosError('failed', 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

interface SetupOptions {
  membership?: unknown;
  emails?: unknown;
  overrides?: Record<string, unknown>;
}

function setup({
  membership = { state: 'active' },
  emails = [{ email: 'dev@1financep2p.com', verified: true, primary: true }],
  overrides = {},
}: SetupOptions = {}) {
  const config = {
    get: (key: string) => ({ ...env, ...overrides })[key],
  } as unknown as ConfigService<Env, true>;
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'gho_user' } });
  jest.spyOn(axios, 'get').mockImplementation((url: string) => {
    if (url.endsWith('/user')) {
      return Promise.resolve({ data: { login: 'dev', name: 'Dev', avatar_url: null } });
    }
    if (url.includes('/user/memberships/orgs/')) {
      return membership instanceof Error
        ? Promise.reject(membership)
        : Promise.resolve({ data: membership });
    }
    if (url.includes('/user/emails')) return Promise.resolve({ data: emails });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  return new AuthService(config);
}

const reason = (promise: Promise<unknown>) =>
  promise.then(
    () => 'signed-in',
    (error: unknown) => (error instanceof SignInError ? error.reason : 'other'),
  );

describe('AuthService.signIn', () => {
  afterEach(() => jest.restoreAllMocks());

  it('signs in an active org member with a verified company email', async () => {
    const session = await setup().signIn('code');
    expect(session).toMatchObject({ login: 'dev', email: 'dev@1financep2p.com' });
    // The OAuth token only proves identity; it is not kept in the session.
    expect(JSON.stringify(session)).not.toContain('gho_user');
    expect(session.exp).toBeGreaterThan(Date.now() / 1000);
  });

  it('prefers the primary company email when there are several', async () => {
    const session = await setup({
      emails: [
        { email: 'other@1financep2p.com', verified: true, primary: false },
        { email: 'me@gmail.com', verified: true, primary: false },
        { email: 'Main@1FinanceP2P.com', verified: true, primary: true },
      ],
    }).signIn('code');
    expect(session.email).toBe('Main@1FinanceP2P.com');
  });

  it.each([
    ['no company email', [{ email: 'me@gmail.com', verified: true, primary: true }]],
    [
      'an unverified company email',
      [{ email: 'dev@1financep2p.com', verified: false, primary: true }],
    ],
    ['a look-alike domain', [{ email: 'dev@evil1financep2p.com', verified: true, primary: true }]],
    [
      'a subdomain address',
      [{ email: 'dev@mail.1financep2p.com.evil.io', verified: true, primary: true }],
    ],
  ])('rejects a user with %s', async (_label, emails) => {
    await expect(reason(setup({ emails }).signIn('code'))).resolves.toBe('email_domain');
  });

  it.each([
    ['a pending invitation', { state: 'pending' }, 'not_member'],
    ['no membership', httpError(404), 'not_member'],
    ['an org that has not approved the app', httpError(403), 'org_restricted'],
  ])('rejects %s', async (_label, membership, expected) => {
    await expect(reason(setup({ membership }).signIn('code'))).resolves.toBe(expected);
  });

  it('fails when GitHub does not issue a token', async () => {
    const service = setup();
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { error: 'bad_verification_code' } });
    await expect(reason(service.signIn('code'))).resolves.toBe('exchange');
  });

  it('skips the checks that are not configured', async () => {
    const service = setup({
      overrides: { GITHUB_ALLOWED_ORG: undefined, ALLOWED_EMAIL_DOMAIN: undefined },
      membership: httpError(404),
      emails: [],
    });
    await expect(service.signIn('code')).resolves.toMatchObject({ email: null });
  });
});

describe('session cookie', () => {
  const secret = 'x'.repeat(32);
  const session = {
    login: 'dev',
    name: null,
    email: 'dev-secret-address@1financep2p.com',
    avatarUrl: null,
    exp: Math.floor(Date.now() / 1000) + 60,
  };

  it('round-trips and is encrypted, not just encoded', () => {
    const value = encodeSession(session, secret);
    expect(Buffer.from(value, 'base64url').toString('latin1')).not.toContain('secret-address');
    expect(decodeSession(value, secret)).toEqual(session);
  });

  it('rejects a different secret, tampering and expiry', () => {
    const value = encodeSession(session, secret);
    expect(decodeSession(value, 'y'.repeat(32))).toBeNull();
    const bytes = Buffer.from(value, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    expect(decodeSession(bytes.toString('base64url'), secret)).toBeNull();
    expect(decodeSession(encodeSession({ ...session, exp: 1 }, secret), secret)).toBeNull();
  });
});
