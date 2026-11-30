import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosInstance, type AxiosResponse, isAxiosError } from 'axios';
import { GithubTokenRequiredException } from '../auth/github-token.verifier';
import { currentGithubToken, currentSession } from '../auth/request-context';
import { withRetry } from '../common/retry';
import type { Env } from '../config/env.validation';
import { githubRetryDelay, githubWriteRetryDelay, toGithubHttpException } from './github-errors';

const GITHUB_API_URL = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
const MAX_RETRIES = 2;

/** Thin GitHub REST client. The token is only ever sent in the Authorization header. */
@Injectable()
export class GithubClient {
  private readonly logger = new Logger(GithubClient.name);
  private readonly http: AxiosInstance;

  constructor(config: ConfigService<Env, true>) {
    const serverToken = config.get('GITHUB_TOKEN', { infer: true });

    this.http = axios.create({
      baseURL: GITHUB_API_URL,
      timeout: REQUEST_TIMEOUT_MS,
      maxContentLength: MAX_RESPONSE_BYTES,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ai-sonarqube-issue-fixer',
      },
    });
    // Act as the signed-in user with their own token, so they only reach repositories they can
    // access and comments are posted under their name. GITHUB_TOKEN is only used outside a user
    // request (there are none today: every GitHub route requires sign-in).
    this.http.interceptors.request.use((request) => {
      const token = currentSession() ? currentGithubToken() : serverToken;
      if (token) request.headers.set('Authorization', `Bearer ${token}`);
      return request;
    });
  }

  async get<T>(path: string, params?: Record<string, string | number>): Promise<T> {
    return this.send('GET', path, () => this.http.get<T>(path, { params }), githubRetryDelay);
  }

  /** GET returning the raw text body, e.g. file contents with the `raw` media type. */
  async getText(path: string, params: Record<string, string>): Promise<string> {
    return this.send(
      'GET',
      path,
      () =>
        this.http.get<string>(path, {
          params,
          responseType: 'text',
          headers: { Accept: 'application/vnd.github.raw+json' },
        }),
      githubRetryDelay,
    );
  }

  /** GETs every page of a list endpoint (up to `maxPages` × 100 items). */
  async getAll<T>(path: string, maxPages = 10): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const batch = await this.get<T[]>(path, { per_page: 100, page });
      items.push(...batch);
      if (batch.length < 100) break;
    }
    return items;
  }

  /** Writes are only retried on explicit rate-limit waits, so a comment is never posted twice. */
  async post<T>(path: string, body: unknown): Promise<T> {
    return this.send('POST', path, () => this.http.post<T>(path, body), githubWriteRetryDelay);
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    return this.send('PATCH', path, () => this.http.patch<T>(path, body), githubWriteRetryDelay);
  }

  private async send<T>(
    method: string,
    path: string,
    request: () => Promise<AxiosResponse<T>>,
    getDelay: (error: unknown, attempt: number) => number | null,
  ): Promise<T> {
    if (currentSession() && !currentGithubToken()) throw new GithubTokenRequiredException();
    try {
      const response = await withRetry(request, { retries: MAX_RETRIES, getDelay });
      return response.data;
    } catch (error) {
      // Log only method, path and status – never headers or bodies.
      const detail = isAxiosError(error) ? (error.response?.status ?? error.code) : 'unknown';
      this.logger.warn(`${method} ${path} failed: ${String(detail)}`);
      // The user's token expired or was revoked: ask them for a new one.
      if (detail === 401 && currentSession()) {
        throw new GithubTokenRequiredException(
          'Your GitHub token is invalid, expired or revoked. Enter a new one.',
        );
      }
      throw toGithubHttpException(error);
    }
  }
}
