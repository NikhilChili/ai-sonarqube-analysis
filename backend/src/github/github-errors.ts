import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { isAxiosError } from 'axios';
import {
  httpRetryDelay,
  responseHeader as header,
  TIMEOUT_ERROR_CODES,
} from '../common/http-retry';

/** Retry policy for GitHub: shared transient-error policy plus secondary rate limits (403/429 + Retry-After). */
export function githubRetryDelay(error: unknown, attempt: number): number | null {
  return httpRetryDelay(error, attempt, [403, 429]);
}

/** Writes (POST/PATCH) are retried only when GitHub explicitly asks us to wait (secondary rate limit). */
export function githubWriteRetryDelay(error: unknown, attempt: number): number | null {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status === 403 || status === 429 ? httpRetryDelay(error, attempt, [403, 429]) : null;
}

function githubErrorDetail(data: unknown): string | null {
  const body = data as { message?: unknown; errors?: { message?: unknown }[] } | undefined;
  const detail = body?.errors?.[0]?.message ?? body?.message;
  return typeof detail === 'string' && detail ? detail.slice(0, 200) : null;
}

function isRateLimited(status: number, headers: unknown): boolean {
  return (
    status === 429 ||
    (status === 403 &&
      (header(headers, 'x-ratelimit-remaining') === '0' ||
        header(headers, 'retry-after') !== undefined))
  );
}

function describeReset(headers: unknown): string {
  const reset = Number(header(headers, 'x-ratelimit-reset'));
  if (!Number.isFinite(reset) || reset <= 0) return 'later';
  const minutes = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60_000));
  return `in about ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * Converts a GitHub/Axios error into a safe HttpException. Never includes request headers
 * (which carry the token) or raw upstream response bodies in the message.
 */
export function toGithubHttpException(error: unknown): HttpException {
  if (error instanceof HttpException) return error;
  if (!isAxiosError(error))
    return new BadGatewayException('Unexpected error while contacting GitHub.');

  if (!error.response) {
    if (error.code && TIMEOUT_ERROR_CODES.has(error.code)) {
      return new GatewayTimeoutException('GitHub did not respond in time. Please try again.');
    }
    return new BadGatewayException('Could not reach GitHub. Check the backend network connection.');
  }

  const { status, headers } = error.response;

  if (status === 404) {
    return new NotFoundException(
      'Pull Request not found, or your GitHub account cannot access this repository.',
    );
  }
  if (status === 401) {
    return new BadGatewayException(
      'GitHub rejected the configured token. Check GITHUB_TOKEN on the backend.',
    );
  }
  if (isRateLimited(status, headers)) {
    return new HttpException(
      `GitHub API rate limit exceeded. Try again ${describeReset(headers)}.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (status === 403) {
    return new BadGatewayException(
      'GitHub denied access to this repository. Make sure your GitHub account can access it and that the organization has approved this app.',
    );
  }
  if (status === 422) {
    // e.g. an inline comment on a line that is not part of the diff.
    const detail = githubErrorDetail(error.response.data);
    return new UnprocessableEntityException(
      `GitHub rejected the request${detail ? `: ${detail}` : '.'}`,
    );
  }
  if (status >= 500) {
    return new BadGatewayException('GitHub is temporarily unavailable. Please try again.');
  }
  return new BadGatewayException(`GitHub request failed (HTTP ${status}).`);
}
