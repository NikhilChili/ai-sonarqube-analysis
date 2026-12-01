import { HttpStatus } from '../http/errors';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { toSonarHttpException } from './sonarqube-errors';

function httpError(status: number, data: unknown = {}): AxiosError {
  const config = { headers: new AxiosHeaders({ Authorization: 'Bearer squ_secret' }) };
  const response = { status, statusText: '', headers: {}, config, data } as AxiosResponse;
  return new AxiosError(`HTTP ${status}`, undefined, config, undefined, response);
}

describe('toSonarHttpException', () => {
  it.each([
    [httpError(401), HttpStatus.BAD_GATEWAY, /SONARQUBE_TOKEN/],
    [httpError(403), HttpStatus.BAD_GATEWAY, /permission/],
    [httpError(404), HttpStatus.NOT_FOUND, /project not found/],
    [httpError(429), HttpStatus.TOO_MANY_REQUESTS, /rate limiting/],
    [httpError(500), HttpStatus.BAD_GATEWAY, /internal error \(HTTP 500\)/],
    [httpError(504), HttpStatus.BAD_GATEWAY, /not responding \(HTTP 504 from its gateway\)/],
    [
      httpError(400, { errors: [{ msg: 'Value of parameter x is invalid' }] }),
      HttpStatus.BAD_GATEWAY,
      /parameter x/,
    ],
    [new AxiosError('t', 'ECONNABORTED'), HttpStatus.GATEWAY_TIMEOUT, /did not respond/],
    [new AxiosError('n', 'ENOTFOUND'), HttpStatus.BAD_GATEWAY, /SONARQUBE_URL/],
  ])('maps %s', (error, status, message) => {
    const exception = toSonarHttpException(error, 'SonarQube project not found.');
    expect(exception.getStatus()).toBe(status);
    expect(exception.message).toMatch(message);
    expect(JSON.stringify(exception.getResponse())).not.toContain('squ_secret');
  });
});
