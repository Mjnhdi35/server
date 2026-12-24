/** An error answered with its own HTTP status and error code, as the envelope in api-response.ts describes. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const httpErrors = {
  badRequest: (message: string): HttpError =>
    new HttpError(400, 'BAD_REQUEST', message),
  validation: (issues: readonly string[]): HttpError =>
    new HttpError(400, 'VALIDATION_FAILED', 'Validation failed', issues),
  unauthorized: (message: string): HttpError =>
    new HttpError(401, 'UNAUTHORIZED', message),
  forbidden: (): HttpError => new HttpError(403, 'FORBIDDEN', 'Forbidden'),
  notFound: (message: string): HttpError =>
    new HttpError(404, 'NOT_FOUND', message),
  conflict: (message: string): HttpError =>
    new HttpError(409, 'CONFLICT', message),
  tooManyRequests: (): HttpError =>
    new HttpError(429, 'TOO_MANY_REQUESTS', 'Too Many Requests'),
};
