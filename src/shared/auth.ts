/** The signed-in GitHub user, as exposed to the browser (never includes the token). */
export interface AuthUser {
  login: string;
  name: string | null;
  /** Verified email in the allowed domain (null when no domain is required). */
  email: string | null;
  avatarUrl: string | null;
}

/** Response body of `GET /api/auth/session`. */
export interface AuthSessionResponse {
  /** False when GitHub sign-in is not configured on the backend. */
  configured: boolean;
  /** GitHub organization users must belong to, if restricted. */
  allowedOrg: string | null;
  /** Email domain users must have a verified address in, if restricted. */
  allowedEmailDomain: string | null;
  user: AuthUser | null;
}

/** Reasons the GitHub sign-in can fail, passed to `/sign-in?error=…`. */
export const AUTH_ERRORS = [
  'not_configured',
  'state',
  'denied',
  'exchange',
  'not_member',
  'org_restricted',
  'email_domain',
  'failed',
] as const;
export type AuthError = (typeof AUTH_ERRORS)[number];

/** Header that carries the user's own GitHub token to the backend. */
export const GITHUB_TOKEN_HEADER = 'X-GitHub-Token';

/** Response body of `GET /api/auth/github-token`. */
export interface GithubTokenStatus {
  valid: true;
  login: string;
}

/** `code` in the 428 error body when a GitHub token is missing or rejected. */
export const GITHUB_TOKEN_REQUIRED = 'github_token_required';
