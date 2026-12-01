/**
 * Minimal supertest-style client that calls the Next.js Route Handlers in-process, so e2e tests
 * exercise the real request pipeline (session cookie, auth, body validation, error mapping).
 */
import * as aiAnalyzeIssue from '@/app/api/ai/analyze-issue/route';
import * as aiCommitSuggestion from '@/app/api/ai/commit-suggestion/route';
import * as authGithubCallback from '@/app/api/auth/github/callback/route';
import * as authGithubLogin from '@/app/api/auth/github/login/route';
import * as authGithubToken from '@/app/api/auth/github-token/route';
import * as authLogout from '@/app/api/auth/logout/route';
import * as authSession from '@/app/api/auth/session/route';
import * as githubComments from '@/app/api/github/comments/route';
import * as githubCommentsPreview from '@/app/api/github/comments/preview/route';
import * as githubPullRequest from '@/app/api/github/pull-request/route';
import * as health from '@/app/api/health/route';
import * as sonarqubeIssues from '@/app/api/sonarqube/pull-request-issues/route';

type Handler = (request: Request) => Promise<Response>;

const routes: Record<string, Partial<Record<string, Handler>>> = {
  '/api/ai/analyze-issue': aiAnalyzeIssue,
  '/api/ai/commit-suggestion': aiCommitSuggestion,
  '/api/auth/github/callback': authGithubCallback,
  '/api/auth/github/login': authGithubLogin,
  '/api/auth/github-token': authGithubToken,
  '/api/auth/logout': authLogout,
  '/api/auth/session': authSession,
  '/api/github/comments': githubComments,
  '/api/github/comments/preview': githubCommentsPreview,
  '/api/github/pull-request': githubPullRequest,
  '/api/health': health,
  '/api/sonarqube/pull-request-issues': sonarqubeIssues,
};

export interface TestResponse {
  status: number;
  /** Lower-cased header names; `set-cookie` is a list. */
  headers: Record<string, string | string[]>;
  body: unknown;
}

class TestRequest implements PromiseLike<TestResponse> {
  private readonly headers = new Headers();
  private payload: string | undefined;
  private readonly checks: ((response: TestResponse) => void)[] = [];

  constructor(
    private readonly method: string,
    private readonly url: string,
  ) {}

  set(name: string, value: string): this {
    this.headers.set(name, value);
    return this;
  }

  /** Objects are sent as JSON; strings as-is (with any Content-Type set before). */
  send(body: unknown): this {
    const json = typeof body !== 'string';
    this.payload = json ? JSON.stringify(body) : body;
    if (!this.headers.has('content-type')) {
      this.headers.set('content-type', json ? 'application/json' : 'text/plain');
    }
    return this;
  }

  expect(status: number, body?: unknown): this {
    const checkBody = arguments.length > 1;
    this.checks.push((response) => {
      expect({ status: response.status, body: response.body }).toEqual(
        expect.objectContaining({ status }),
      );
      if (checkBody) expect(response.body).toEqual(body);
    });
    return this;
  }

  then<A = TestResponse, B = never>(
    onFulfilled?: ((value: TestResponse) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.run().then(onFulfilled, onRejected);
  }

  private async run(): Promise<TestResponse> {
    const url = new URL(this.url, 'http://localhost:3001');
    const route = routes[url.pathname];
    if (!route) throw new Error(`No route handler for ${url.pathname}`);
    const handler = route[this.method];
    const res = handler
      ? await handler(
          new Request(url, { method: this.method, headers: this.headers, body: this.payload }),
        )
      : new Response(null, { status: 405 });

    const headers: TestResponse['headers'] = {};
    res.headers.forEach((value, name) => {
      if (name !== 'set-cookie') headers[name] = value;
    });
    const cookies = res.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    const text = await res.text();
    const body: unknown = res.headers.get('content-type')?.includes('json')
      ? JSON.parse(text)
      : text || {};

    const response = { status: res.status, headers, body };
    for (const check of this.checks) check(response);
    return response;
  }
}

/** `request().get('/api/health').expect(200)` – like supertest, but against the route handlers. */
export function request() {
  return {
    get: (url: string) => new TestRequest('GET', url),
    post: (url: string) => new TestRequest('POST', url),
  };
}
