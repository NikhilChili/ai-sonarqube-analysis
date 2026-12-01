import type {
  AnalyzeIssueRequest,
  AuthSessionResponse,
  GithubTokenStatus,
  CommitSuggestion,
  CommitSuggestionRequest,
  ApiErrorResponse,
  HealthResponse,
  InspectPullRequestRequest,
  IssueAnalysis,
  PostCommentsRequest,
  PostCommentsResponse,
  PreviewCommentsResponse,
  PullRequestIssuesResponse,
  PullRequestResponse,
} from '@/shared';
import { GITHUB_TOKEN_HEADER, GITHUB_TOKEN_REQUIRED } from '@/shared';
import { githubToken } from './github-token';

/** Error with a user-facing message derived from the backend response. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorMessage(body: unknown, status: number): string {
  const message = (body as Partial<ApiErrorResponse> | null)?.message;
  if (Array.isArray(message)) return message.join(' ');
  if (typeof message === 'string' && message) return message;
  // A non-JSON 5xx means the request never reached the API routes (e.g. the server is restarting).
  return status >= 500
    ? 'The server is unavailable. Please try again in a moment.'
    : `Request failed (HTTP ${status}).`;
}

/** Calls the app's own `/api/*` Route Handlers (same origin, so the session cookie is sent). */
async function request<T>(
  path: string,
  { timeoutMs, signal, ...init }: RequestInit & { timeoutMs: number },
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  // A caller-supplied token is a candidate being verified, not the stored one.
  const candidateToken = new Headers(init.headers).has(GITHUB_TOKEN_HEADER);
  let response: Response;
  try {
    const headers = new Headers(init.headers);
    const token = githubToken.get();
    if (token && !candidateToken) headers.set(GITHUB_TOKEN_HEADER, token);
    response = await fetch(path, {
      ...init,
      headers,
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (timeout.aborted) throw new ApiError('The request timed out. Please try again.', 0);
    throw error;
  }

  const body: unknown = await response.json().catch(() => null);
  // Session expired or GitHub access revoked: send the user back to sign in.
  if (response.status === 401 && typeof window !== 'undefined') redirectToSignIn();
  // GitHub token missing, expired or revoked: forget it so the app asks for a new one.
  if (
    response.status === 428 &&
    (body as { code?: unknown } | null)?.code === GITHUB_TOKEN_REQUIRED &&
    !candidateToken
  ) {
    githubToken.clear();
  }
  if (!response.ok) throw new ApiError(errorMessage(body, response.status), response.status);
  return body as T;
}

export function redirectToSignIn() {
  // A full navigation on purpose: it drops all in-memory data of the expired session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (window.location.pathname !== '/sign-in') window.location.assign('/sign-in');
}

/** The signed-in user (or `null`) and whether GitHub sign-in is configured. Never redirects. */
export async function fetchSession(signal?: AbortSignal): Promise<AuthSessionResponse> {
  const response = await fetch('/api/auth/session', {
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(5_000)])
      : AbortSignal.timeout(5_000),
  });
  if (!response.ok)
    throw new ApiError(
      errorMessage(await response.json().catch(() => null), response.status),
      response.status,
    );
  return (await response.json()) as AuthSessionResponse;
}

/** Checks that `token` is a valid GitHub token of the signed-in user (before saving it). */
export function verifyGithubToken(token: string): Promise<GithubTokenStatus> {
  return request<GithubTokenStatus>('/api/auth/github-token', {
    headers: { [GITHUB_TOKEN_HEADER]: token },
    timeoutMs: 15_000,
  });
}

export async function signOut(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' }).catch(() => undefined);
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health', { signal, timeoutMs: 5_000 });
}

export function fetchPullRequest(url: string, signal?: AbortSignal): Promise<PullRequestResponse> {
  const body: InspectPullRequestRequest = { url };
  return request<PullRequestResponse>('/api/github/pull-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    timeoutMs: 30_000,
  });
}

export function fetchPullRequestIssues(
  url: string,
  signal?: AbortSignal,
): Promise<PullRequestIssuesResponse> {
  const body: InspectPullRequestRequest = { url };
  return request<PullRequestIssuesResponse>('/api/sonarqube/pull-request-issues', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    timeoutMs: 60_000,
  });
}

const postJson = <T>(path: string, body: unknown, timeoutMs: number, signal?: AbortSignal) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    timeoutMs,
  });

/** Claude explanation and fix suggestion for one SonarQube issue. */
export function fetchIssueAnalysis(
  url: string,
  issueKey: string,
  signal?: AbortSignal,
): Promise<IssueAnalysis> {
  const body: AnalyzeIssueRequest = { url, issueKey };
  return postJson<IssueAnalysis>('/api/ai/analyze-issue', body, 140_000, signal);
}

/** Read-only preview of where each selected analysis would be posted. */
export function previewComments(
  url: string,
  issueKeys: string[],
  suggestionIssueKeys: string[] = [],
): Promise<PreviewCommentsResponse> {
  const body: PostCommentsRequest = { url, issueKeys, suggestionIssueKeys };
  return postJson<PreviewCommentsResponse>('/api/github/comments/preview', body, 30_000);
}

/** Publishes the selected analyses to the PR. */
export function postComments(
  url: string,
  issueKeys: string[],
  suggestionIssueKeys: string[] = [],
): Promise<PostCommentsResponse> {
  const body: PostCommentsRequest = { url, issueKeys, suggestionIssueKeys };
  return postJson<PostCommentsResponse>('/api/github/comments', body, 140_000);
}

/** Optional: exact line replacement for a one-click GitHub "Commit suggestion". */
export function fetchCommitSuggestion(
  url: string,
  issueKey: string,
  signal?: AbortSignal,
): Promise<CommitSuggestion> {
  const body: CommitSuggestionRequest = { url, issueKey };
  return postJson<CommitSuggestion>('/api/ai/commit-suggestion', body, 140_000, signal);
}
