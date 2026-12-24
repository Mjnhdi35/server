import { BusinessError } from '../errors/business-error.js';
import { HttpError } from '../errors/http-error.js';
import { type ApiResponse, errorResponse } from '../responses/api-response.js';

export type ClassifiedError = {
  readonly kind: 'business' | 'system';
  readonly statusCode: number;
  readonly body: ApiResponse;
};

const INTERNAL_SERVER_ERROR = 500;
const SERVICE_UNAVAILABLE = 503;

export function classifyError(exception: unknown): ClassifiedError {
  if (exception instanceof BusinessError) {
    return {
      kind: 'business',
      statusCode: exception.status,
      body: errorResponse(exception.status, exception.code, exception.message),
    };
  }
  if (exception instanceof HttpError) {
    return classifyHttpError(exception);
  }
  const clientStatus = clientStatusOf(exception);
  if (clientStatus !== undefined) {
    return {
      kind: 'business',
      statusCode: clientStatus,
      body: errorResponse(
        clientStatus,
        'BAD_REQUEST',
        exception instanceof Error ? exception.message : 'Bad request',
      ),
    };
  }
  return systemError(INTERNAL_SERVER_ERROR);
}

function classifyHttpError(exception: HttpError): ClassifiedError {
  if (exception.status >= INTERNAL_SERVER_ERROR) {
    return systemError(exception.status);
  }
  return {
    kind: 'business',
    statusCode: exception.status,
    body: errorResponse(
      exception.status,
      exception.code,
      exception.message,
      exception.details,
    ),
  };
}

/** Errors from the body parser carry the status they want (`400` for malformed JSON). */
function clientStatusOf(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) {
    return undefined;
  }
  if (!('status' in exception) || typeof exception.status !== 'number') {
    return undefined;
  }
  const status = exception.status;
  return status >= 400 && status < 500 ? status : undefined;
}

function systemError(statusCode: number): ClassifiedError {
  if (statusCode === SERVICE_UNAVAILABLE) {
    return {
      kind: 'system',
      statusCode,
      body: errorResponse(
        statusCode,
        'SERVICE_UNAVAILABLE',
        'Service unavailable',
      ),
    };
  }
  return {
    kind: 'system',
    statusCode: INTERNAL_SERVER_ERROR,
    body: errorResponse(
      INTERNAL_SERVER_ERROR,
      'INTERNAL_ERROR',
      'Internal server error',
    ),
  };
}
