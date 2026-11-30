import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosInstance, isAxiosError } from 'axios';
import { httpRetryDelay } from '../common/http-retry';
import { withRetry } from '../common/retry';
import type { Env } from '../config/env.validation';
import { toSonarHttpException } from './sonarqube-errors';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
const MAX_RETRIES = 2;

type Params = Record<string, string | number>;

/** Read-only SonarQube Web API client. The token is only ever sent in the Authorization header. */
@Injectable()
export class SonarqubeClient {
  private readonly logger = new Logger(SonarqubeClient.name);
  private readonly http: AxiosInstance | null;
  /** Base URL of the SonarQube UI, used to build links to issues. */
  readonly baseUrl: string | null;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SONARQUBE_URL', { infer: true });
    const token = config.get('SONARQUBE_TOKEN', { infer: true });
    this.baseUrl = url ? url.replace(/\/+$/, '') : null;
    this.http =
      this.baseUrl && token
        ? axios.create({
            baseURL: this.baseUrl,
            timeout: REQUEST_TIMEOUT_MS,
            maxContentLength: MAX_RESPONSE_BYTES,
            maxRedirects: 0,
            headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
          })
        : null;
  }

  get isConfigured(): boolean {
    return this.http !== null;
  }

  /** GET a JSON endpoint. 404 is mapped to `notFoundMessage`. */
  async getJson<T>(path: string, params: Params, notFoundMessage: string): Promise<T> {
    return this.request<T>(path, params, 'json', notFoundMessage);
  }

  /** GET a JSON endpoint, returning `null` on 404 (e.g. an API missing in Community Edition). */
  async getJsonOrNull<T>(path: string, params: Params): Promise<T | null> {
    try {
      return await this.request<T>(path, params, 'json', 'not found', { quietNotFound: true });
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * GET optional JSON, returning `null` on 404 and on 401/403. Analysis tokens (`sqa_…`) may list
   * issues but are denied some read APIs such as `components/show`.
   */
  async getJsonIfPermitted<T>(path: string, params: Params): Promise<T | null> {
    try {
      return await this.request<T>(path, params, 'json', 'not found', {
        quietNotFound: true,
        nullOnDenied: true,
      });
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /** GET a plain-text endpoint for optional data; any failure (already logged) yields `null`. */
  async getTextOrNull(path: string, params: Params): Promise<string | null> {
    try {
      return await this.request<string>(path, params, 'text', 'not found');
    } catch {
      return null;
    }
  }

  private async request<T>(
    path: string,
    params: Params,
    responseType: 'json' | 'text',
    notFoundMessage: string,
    { quietNotFound = false, nullOnDenied = false } = {},
  ): Promise<T> {
    if (!this.http) throw new Error('SonarQube client is not configured');
    const http = this.http;
    try {
      const response = await withRetry(() => http.get<T>(path, { params, responseType }), {
        retries: MAX_RETRIES,
        getDelay: (error, attempt) => httpRetryDelay(error, attempt),
      });
      return response.data;
    } catch (error) {
      // Log only path and status – never headers, params with code, or bodies.
      const detail = isAxiosError(error) ? (error.response?.status ?? error.code) : 'unknown';
      if (nullOnDenied && (detail === 401 || detail === 403)) return null as T;
      if (!(quietNotFound && detail === 404))
        this.logger.warn(`GET ${path} failed: ${String(detail)}`);
      throw toSonarHttpException(error, notFoundMessage);
    }
  }
}

function isNotFound(error: unknown): boolean {
  return (error as { getStatus?: () => number }).getStatus?.() === 404;
}
