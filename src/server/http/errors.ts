/**
 * HTTP errors thrown by server code and turned into JSON responses by `apiRoute` (see ./route.ts).
 *
 * Response bodies keep the established shape the frontend reads:
 * `{ statusCode, message, error? }`, or a custom object (e.g. `{ ..., code: 'github_token_required' }`).
 */

export const HttpStatus = {
  OK: 200,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UNPROCESSABLE_ENTITY: 422,
  PRECONDITION_REQUIRED: 428,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
} as const;

export type HttpStatus = (typeof HttpStatus)[keyof typeof HttpStatus];

type ResponseBody = string | Record<string, unknown>;

export class HttpException extends Error {
  constructor(
    private readonly response: ResponseBody,
    private readonly status: number,
  ) {
    super(
      typeof response === 'string'
        ? response
        : typeof response.message === 'string'
          ? response.message
          : 'Http Exception',
    );
    this.name = new.target.name;
  }

  getStatus(): number {
    return this.status;
  }

  getResponse(): ResponseBody {
    return this.response;
  }

  /** The JSON body sent to the client. */
  toJSON(): Record<string, unknown> {
    return typeof this.response === 'string'
      ? { statusCode: this.status, message: this.response }
      : this.response;
  }
}

function standard(status: number, error: string) {
  return class extends HttpException {
    constructor(message: string = error) {
      super({ message, error, statusCode: status }, status);
    }
  };
}

export class BadRequestException extends standard(HttpStatus.BAD_REQUEST, 'Bad Request') {}
export class UnauthorizedException extends standard(HttpStatus.UNAUTHORIZED, 'Unauthorized') {}
export class ForbiddenException extends standard(HttpStatus.FORBIDDEN, 'Forbidden') {}
export class NotFoundException extends standard(HttpStatus.NOT_FOUND, 'Not Found') {}
export class PayloadTooLargeException extends standard(
  HttpStatus.PAYLOAD_TOO_LARGE,
  'Payload Too Large',
) {}
export class UnprocessableEntityException extends standard(
  HttpStatus.UNPROCESSABLE_ENTITY,
  'Unprocessable Entity',
) {}
export class BadGatewayException extends standard(HttpStatus.BAD_GATEWAY, 'Bad Gateway') {}
export class ServiceUnavailableException extends standard(
  HttpStatus.SERVICE_UNAVAILABLE,
  'Service Unavailable',
) {}
export class GatewayTimeoutException extends standard(
  HttpStatus.GATEWAY_TIMEOUT,
  'Gateway Timeout',
) {}
