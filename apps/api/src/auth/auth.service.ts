import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { isAxiosError } from 'axios';
import type { AuthError } from '@ai-sonar/shared';
import type { Env } from '../config/env.validation';
import { SESSION_TTL_SECONDS, type Session } from './session';

const GITHUB_WEB_URL = 'https://github.com';
const GITHUB_API_URL = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 10_000;
/**
 * Sign-in only proves identity: `read:org` checks organization membership and `user:email` reads
 * verified emails. Repository access uses each user's own GitHub token instead (no `repo` scope).
 */
export const OAUTH_SCOPES = 'read:org user:email';

/** A sign-in failure with a reason the sign-in page can explain. */
export class SignInError extends Error {
  constructor(readonly reason: AuthError) {
    super(reason);
  }
}

interface GithubEmailPayload {
  email: string;
  verified: boolean;
  primary: boolean;
}

interface GithubUserPayload {
  login: string;
  name: string | null;
  avatar_url: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  get isConfigured(): boolean {
    return Boolean(
      this.config.get('GITHUB_CLIENT_ID', { infer: true }) &&
      this.config.get('GITHUB_CLIENT_SECRET', { infer: true }) &&
      this.config.get('SESSION_SECRET', { infer: true }),
    );
  }

  get appUrl(): string {
    return this.config.get('APP_URL', { infer: true }).replace(/\/+$/, '');
  }

  get allowedOrg(): string | null {
    return this.config.get('GITHUB_ALLOWED_ORG', { infer: true }) ?? null;
  }

  /** Users need a verified email in this domain (e.g. `1financep2p.com`), if set. */
  get allowedEmailDomain(): string | null {
    return this.config.get('ALLOWED_EMAIL_DOMAIN', { infer: true })?.toLowerCase() ?? null;
  }

  get sessionSecret(): string {
    return this.config.get('SESSION_SECRET', { infer: true }) ?? '';
  }

  /** Cookies are `Secure` whenever the app is served over HTTPS. */
  get secureCookies(): boolean {
    return this.appUrl.startsWith('https://');
  }

  get callbackUrl(): string {
    return `${this.appUrl}/api/auth/github/callback`;
  }

  authorizeUrl(state: string): string {
    const url = new URL('/login/oauth/authorize', GITHUB_WEB_URL);
    url.searchParams.set('client_id', this.config.get('GITHUB_CLIENT_ID', { infer: true }) ?? '');
    url.searchParams.set('redirect_uri', this.callbackUrl);
    url.searchParams.set('scope', OAUTH_SCOPES);
    url.searchParams.set('state', state);
    url.searchParams.set('allow_signup', 'false');
    return url.toString();
  }

  /**
   * Exchanges the OAuth code, loads the user and enforces the organization and email rules. The
   * OAuth token is only used here and is not kept.
   */
  async signIn(code: string): Promise<Session> {
    const token = await this.exchangeCode(code);
    const user = await this.githubGet<GithubUserPayload>('/user', token).catch((error) => {
      this.logFailure('GET /user', error);
      throw new SignInError('failed');
    });
    await this.assertOrgMember(token);
    const email = await this.allowedEmail(token);
    return {
      login: user.login,
      name: user.name,
      email,
      avatarUrl: user.avatar_url,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    };
  }

  private async exchangeCode(code: string): Promise<string> {
    try {
      const { data } = await axios.post<{ access_token?: string; error?: string }>(
        `${GITHUB_WEB_URL}/login/oauth/access_token`,
        {
          client_id: this.config.get('GITHUB_CLIENT_ID', { infer: true }),
          client_secret: this.config.get('GITHUB_CLIENT_SECRET', { infer: true }),
          code,
          redirect_uri: this.callbackUrl,
        },
        { headers: { Accept: 'application/json' }, timeout: REQUEST_TIMEOUT_MS },
      );
      if (!data.access_token) {
        // e.g. bad_verification_code, incorrect_client_credentials, redirect_uri_mismatch.
        this.logger.warn(`OAuth code exchange failed: ${String(data.error ?? 'no token')}`);
        throw new SignInError('exchange');
      }
      return data.access_token;
    } catch (error) {
      if (error instanceof SignInError) throw error;
      this.logFailure('OAuth code exchange', error);
      throw new SignInError('exchange');
    }
  }

  private async assertOrgMember(token: string): Promise<void> {
    const org = this.allowedOrg;
    if (!org) return;
    try {
      const membership = await this.githubGet<{ state?: string }>(
        `/user/memberships/orgs/${encodeURIComponent(org)}`,
        token,
      );
      if (membership.state !== 'active') throw new SignInError('not_member');
    } catch (error) {
      if (error instanceof SignInError) throw error;
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === 404) throw new SignInError('not_member');
      // The organization restricts OAuth App access and has not approved this app yet.
      if (status === 403) throw new SignInError('org_restricted');
      this.logFailure('GET membership', error);
      throw new SignInError('failed');
    }
  }

  /**
   * Returns the user's verified email in the allowed domain (preferring the primary one), or `null`
   * when no domain is required. Unverified addresses are ignored: anyone can add any address.
   */
  private async allowedEmail(token: string): Promise<string | null> {
    const domain = this.allowedEmailDomain;
    if (!domain) return null;
    let emails: GithubEmailPayload[];
    try {
      emails = await this.githubGet<GithubEmailPayload[]>('/user/emails?per_page=100', token);
    } catch (error) {
      this.logFailure('GET /user/emails', error);
      throw new SignInError('failed');
    }
    const matching = emails
      .filter((e) => e.verified && e.email.toLowerCase().endsWith(`@${domain}`))
      .sort((a, b) => Number(b.primary) - Number(a.primary));
    if (!matching.length) throw new SignInError('email_domain');
    return matching[0].email;
  }

  private async githubGet<T>(path: string, token: string): Promise<T> {
    const { data } = await axios.get<T>(`${GITHUB_API_URL}${path}`, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ai-sonarqube-issue-fixer',
        Authorization: `Bearer ${token}`,
      },
    });
    return data;
  }

  /** Logs only the step and status – never tokens, codes or response bodies. */
  private logFailure(step: string, error: unknown) {
    const detail = isAxiosError(error) ? (error.response?.status ?? error.code) : 'unknown';
    this.logger.warn(`${step} failed: ${String(detail)}`);
  }
}
