import { isAxiosError } from 'axios';

const NETWORK_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
]);
// 504 is not retried: a gateway timeout already took the full upstream timeout once.
const RETRYABLE_STATUSES = new Set([502, 503]);
/** Longest server-requested wait we are willing to sit through inside a single API request. */
const MAX_RETRY_AFTER_MS = 5_000;
const BASE_BACKOFF_MS = 300;

export function responseHeader(headers: unknown, name: string): string | undefined {
  const value = (headers as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Shared retry policy for outbound HTTP calls: transient network errors, 502/503 and short
 * `Retry-After` waits on the given statuses. Timeouts are not retried so the overall request stays
 * within the frontend's time budget.
 */
export function httpRetryDelay(
  error: unknown,
  attempt: number,
  retryAfterStatuses: readonly number[] = [429],
): number | null {
  if (!isAxiosError(error)) return null;
  const backoff = BASE_BACKOFF_MS * 3 ** attempt + Math.floor(Math.random() * 100);

  if (!error.response) {
    return error.code && NETWORK_ERROR_CODES.has(error.code) ? backoff : null;
  }

  const { status, headers } = error.response;
  if (RETRYABLE_STATUSES.has(status)) return backoff;

  if (retryAfterStatuses.includes(status)) {
    const retryAfter = Number(responseHeader(headers, 'retry-after'));
    if (Number.isFinite(retryAfter) && retryAfter >= 0 && retryAfter * 1000 <= MAX_RETRY_AFTER_MS) {
      return retryAfter * 1000;
    }
  }
  return null;
}

export const TIMEOUT_ERROR_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);
