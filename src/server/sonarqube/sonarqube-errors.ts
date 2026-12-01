import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '../http/errors';
import { isAxiosError } from 'axios';
import { TIMEOUT_ERROR_CODES } from '../common/http-retry';

/** First SonarQube error message (`{"errors":[{"msg":"…"}]}`), shortened. */
function sonarMessage(data: unknown): string | null {
  const msg = (data as { errors?: { msg?: unknown }[] } | undefined)?.errors?.[0]?.msg;
  return typeof msg === 'string' && msg ? msg.slice(0, 200) : null;
}

/**
 * Converts a SonarQube/Axios error into a safe HttpException. Never includes request headers
 * (which carry the token).
 */
export function toSonarHttpException(error: unknown, notFoundMessage: string): HttpException {
  if (error instanceof HttpException) return error;
  if (!isAxiosError(error)) {
    return new BadGatewayException('Unexpected error while contacting SonarQube.');
  }

  if (!error.response) {
    if (error.code && TIMEOUT_ERROR_CODES.has(error.code)) {
      return new GatewayTimeoutException('SonarQube did not respond in time. Please try again.');
    }
    return new BadGatewayException(
      'Could not reach SonarQube. Check SONARQUBE_URL and the network.',
    );
  }

  const { status } = error.response;
  const data: unknown = error.response.data;
  if (status === 401) {
    return new BadGatewayException(
      'SonarQube rejected the configured token. Check SONARQUBE_TOKEN on the backend.',
    );
  }
  if (status === 403) {
    return new BadGatewayException(
      'The SonarQube token does not have permission to browse this project.',
    );
  }
  if (status === 404) return new NotFoundException(notFoundMessage);
  if (status === 429) {
    return new HttpException(
      'SonarQube is rate limiting requests. Try again shortly.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (status === 502 || status === 503 || status === 504) {
    // Usually returned by the reverse proxy in front of SonarQube when the server is down or restarting.
    return new BadGatewayException(
      `The SonarQube server is not responding (HTTP ${status} from its gateway). It may be down or restarting – check that SonarQube is running, then try again.`,
    );
  }
  if (status >= 500) {
    return new BadGatewayException(
      `SonarQube returned an internal error (HTTP ${status}). Please try again later.`,
    );
  }
  const detail = sonarMessage(data);
  return new BadGatewayException(
    `SonarQube rejected the request (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
  );
}
