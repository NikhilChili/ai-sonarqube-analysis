/** Identifies a Pull Request on github.com. */
export interface PullRequestRef {
  owner: string;
  repo: string;
  pullNumber: number;
}

export type ParsePullRequestUrlResult =
  { ok: true; value: PullRequestRef } | { ok: false; error: string };

export const MAX_PR_URL_LENGTH = 2048;

// GitHub owner: alphanumerics and hyphens, max 39 chars, cannot start with a hyphen.
const OWNER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
// GitHub repository: alphanumerics, '.', '_' and '-', max 100 chars.
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const PULL_NUMBER_PATTERN = /^[1-9]\d{0,9}$/;
const MAX_PULL_NUMBER = 2_147_483_647;
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const EXAMPLE = 'https://github.com/owner/repo/pull/123';

const fail = (error: string): ParsePullRequestUrlResult => ({ ok: false, error });

/**
 * Parses and validates a github.com Pull Request URL such as
 * `https://github.com/owner/repo/pull/123` (trailing `/files`, query strings and fragments are allowed;
 * the `https://` prefix is optional).
 * Used by the frontend for instant feedback and by the backend as the authoritative check.
 */
export function parsePullRequestUrl(input: string): ParsePullRequestUrlResult {
  const raw = input.trim();
  if (!raw) return fail('Enter a GitHub Pull Request URL.');
  if (raw.length > MAX_PR_URL_LENGTH) return fail('The URL is too long.');

  // Accept URLs pasted without a scheme, e.g. "github.com/owner/repo/pull/1".
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return fail(`Enter a valid URL, for example ${EXAMPLE}`);
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return fail('The URL must start with https://');
  }
  if (url.username || url.password) return fail('The URL must not contain credentials.');
  if (!GITHUB_HOSTS.has(url.hostname.toLowerCase()) || url.port) {
    return fail('Only github.com Pull Request URLs are supported.');
  }

  const [owner, repo, kind, number] = url.pathname.split('/').filter(Boolean);
  if (!owner || !repo || kind !== 'pull' || !number) {
    return fail(`The URL must point to a Pull Request, for example ${EXAMPLE}`);
  }
  if (!OWNER_PATTERN.test(owner)) return fail('The repository owner in the URL is not valid.');
  if (!REPO_PATTERN.test(repo) || repo === '.' || repo === '..') {
    return fail('The repository name in the URL is not valid.');
  }
  if (!PULL_NUMBER_PATTERN.test(number) || Number(number) > MAX_PULL_NUMBER) {
    return fail('The Pull Request number in the URL is not valid.');
  }

  return { ok: true, value: { owner, repo, pullNumber: Number(number) } };
}

/** Request body of `POST /api/github/pull-request`. */
export interface InspectPullRequestRequest {
  url: string;
}

export type PullRequestState = 'open' | 'closed' | 'merged';

export interface PullRequestDetails {
  owner: string;
  repo: string;
  number: number;
  title: string;
  state: PullRequestState;
  draft: boolean;
  author: string | null;
  htmlUrl: string;
  baseRef: string;
  headRef: string;
  baseSha: string;
  headSha: string;
  createdAt: string;
  updatedAt: string;
  commits: number;
  additions: number;
  deletions: number;
  changedFiles: number;
}

export type ChangedFileStatus =
  'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged';

export interface ChangedFile {
  filename: string;
  previousFilename: string | null;
  status: ChangedFileStatus;
  additions: number;
  deletions: number;
  changes: number;
  /** Unified diff hunk(s). `null` when GitHub provides no patch (binary or very large files). */
  patch: string | null;
  /** True when the patch was shortened by the backend to limit payload size. */
  patchTruncated: boolean;
}

/** Response body of `POST /api/github/pull-request`. */
export interface PullRequestResponse {
  pullRequest: PullRequestDetails;
  files: ChangedFile[];
  /** True when the PR has more changed files than the backend fetched. */
  filesTruncated: boolean;
}

/** Error body returned by the API routes (see src/server/http/errors.ts). */
export interface ApiErrorResponse {
  statusCode: number;
  message: string | string[];
  error?: string;
}
