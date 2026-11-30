import { HttpStatus } from '@nestjs/common';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { githubRetryDelay, toGithubHttpException } from './github-errors';

function httpError(status: number, headers: Record<string, string> = {}): AxiosError {
  const config = { headers: new AxiosHeaders({ Authorization: 'Bearer ghp_secret' }) };
  const response = { status, statusText: '', headers, config, data: {} } as AxiosResponse;
  return new AxiosError(`HTTP ${status}`, undefined, config, undefined, response);
}

const networkError = (code: string) => new AxiosError('network', code);

describe('toGithubHttpException', () => {
  it.each([
    [httpError(404), HttpStatus.NOT_FOUND, /not found/i],
    [httpError(401), HttpStatus.BAD_GATEWAY, /GITHUB_TOKEN/],
    [httpError(403), HttpStatus.BAD_GATEWAY, /denied access/],
    [httpError(429), HttpStatus.TOO_MANY_REQUESTS, /rate limit/],
    [httpError(403, { 'x-ratelimit-remaining': '0' }), HttpStatus.TOO_MANY_REQUESTS, /rate limit/],
    [httpError(503), HttpStatus.BAD_GATEWAY, /temporarily unavailable/],
    [httpError(422), HttpStatus.UNPROCESSABLE_ENTITY, /GitHub rejected the request/],
    [httpError(409), HttpStatus.BAD_GATEWAY, /HTTP 409/],
    [networkError('ECONNABORTED'), HttpStatus.GATEWAY_TIMEOUT, /did not respond/],
    [networkError('ENOTFOUND'), HttpStatus.BAD_GATEWAY, /Could not reach/],
    [new Error('boom'), HttpStatus.BAD_GATEWAY, /Unexpected/],
  ])('maps %s', (error, status, message) => {
    const exception = toGithubHttpException(error);
    expect(exception.getStatus()).toBe(status);
    expect(exception.message).toMatch(message);
    expect(JSON.stringify(exception.getResponse())).not.toContain('ghp_secret');
  });

  it('includes when the primary rate limit resets', () => {
    const reset = String(Math.floor(Date.now() / 1000) + 10 * 60);
    const exception = toGithubHttpException(
      httpError(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }),
    );
    expect(exception.message).toMatch(/in about 10 minutes/);
  });
});

describe('githubRetryDelay', () => {
  it('retries transient network errors and gateway errors with backoff', () => {
    expect(githubRetryDelay(networkError('ECONNRESET'), 0)).toBeGreaterThanOrEqual(300);
    expect(githubRetryDelay(httpError(502), 1)).toBeGreaterThanOrEqual(900);
  });

  it('honours short Retry-After for secondary rate limits', () => {
    expect(githubRetryDelay(httpError(403, { 'retry-after': '2' }), 0)).toBe(2000);
    expect(githubRetryDelay(httpError(429, { 'retry-after': '60' }), 0)).toBeNull();
  });

  it('does not retry client errors, primary rate limits or timeouts', () => {
    expect(githubRetryDelay(httpError(404), 0)).toBeNull();
    // A gateway timeout already waited the full upstream timeout; retrying would only multiply it.
    expect(githubRetryDelay(httpError(504), 0)).toBeNull();
    expect(githubRetryDelay(httpError(401), 0)).toBeNull();
    expect(githubRetryDelay(httpError(403, { 'x-ratelimit-remaining': '0' }), 0)).toBeNull();
    expect(githubRetryDelay(networkError('ECONNABORTED'), 0)).toBeNull();
    expect(githubRetryDelay(new Error('x'), 0)).toBeNull();
  });
});
