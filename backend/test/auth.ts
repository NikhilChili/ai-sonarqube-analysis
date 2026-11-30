import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { encodeSession, SESSION_COOKIE, type Session } from '../src/auth/session';

/**
 * Import this before `AppModule`: `ConfigModule.forRoot` reads the environment when the module
 * is loaded, and process.env takes precedence over .env files.
 */
export const TEST_SESSION_SECRET = 'e2e-session-secret-0123456789abcdef0123456789';
process.env.SESSION_SECRET = TEST_SESSION_SECRET;
process.env.GITHUB_CLIENT_ID = 'test-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-client-secret';
process.env.APP_URL = 'http://localhost:3001';
process.env.GITHUB_ALLOWED_ORG = 'test-org';
process.env.ALLOWED_EMAIL_DOMAIN = 'example.com';

export function sessionCookie(overrides: Partial<Session> = {}): string {
  const session: Session = {
    login: 'octocat',
    name: 'The Octocat',
    email: 'octocat@example.com',
    avatarUrl: null,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
  return `${SESSION_COOKIE}=${encodeSession(session, TEST_SESSION_SECRET)}`;
}

/** Requests sent as a signed-in user. */
export function signedIn(app: INestApplication<App>) {
  const server = app.getHttpServer();
  return {
    get: (url: string) => request(server).get(url).set('Cookie', sessionCookie()),
    post: (url: string) => request(server).post(url).set('Cookie', sessionCookie()),
  };
}
