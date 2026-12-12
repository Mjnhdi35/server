import { HttpException, HttpStatus } from '@nestjs/common';
import { BusinessError } from '../errors/business-error.js';

export type ErrorBody = {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: unknown;
  };
};

export type ClassifiedError = {
  readonly kind: 'business' | 'system';
  readonly statusCode: number;
  readonly body: ErrorBody;
};

const CLIENT_ERROR_CODES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
};

export function classifyError(exception: unknown): ClassifiedError {
  if (exception instanceof BusinessError) {
    return {
      kind: 'business',
      statusCode: exception.status,
      body: errorBody(exception.code, exception.message),
    };
  }
  if (exception instanceof HttpException) {
    return classifyHttpException(exception);
  }
  return systemError(HttpStatus.INTERNAL_SERVER_ERROR);
}

function classifyHttpException(exception: HttpException): ClassifiedError {
  const statusCode = exception.getStatus();
  if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
    return systemError(statusCode);
  }

  return {
    kind: 'business',
    statusCode,
    body: describeClientError(exception, statusCode),
  };
}

function describeClientError(
  exception: HttpException,
  statusCode: number,
): ErrorBody {
  const response = exception.getResponse();

  if (typeof response === 'string') {
    return errorBody(codeFor(statusCode), response);
  }
  if ('message' in response && Array.isArray(response.message)) {
    return errorBody(
      'VALIDATION_FAILED',
      'Validation failed',
      response.message,
    );
  }
  if ('message' in response && typeof response.message === 'string') {
    return errorBody(codeFor(statusCode), response.message);
  }

  return errorBody(codeFor(statusCode), exception.message);
}

function codeFor(statusCode: number): string {
  return CLIENT_ERROR_CODES[statusCode] ?? 'REQUEST_FAILED';
}

function systemError(statusCode: number): ClassifiedError {
  if (statusCode === HttpStatus.SERVICE_UNAVAILABLE) {
    return {
      kind: 'system',
      statusCode,
      body: errorBody('SERVICE_UNAVAILABLE', 'Service unavailable'),
    };
  }

  return {
    kind: 'system',
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    body: errorBody('INTERNAL_ERROR', 'Internal server error'),
  };
}

function errorBody(
  code: string,
  message: string,
  details?: unknown,
): ErrorBody {
  return {
    error:
      details === undefined ? { code, message } : { code, message, details },
  };
}
