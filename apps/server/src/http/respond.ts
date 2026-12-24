import type { Request, RequestHandler } from 'express';
import { successResponse } from '../common/responses/api-response.js';

/** A handler's result goes into the response envelope with the given status. */
export function respond<
  Params extends Record<string, string> = Record<string, string>,
>(
  status: number,
  handler: (request: Request<Params>) => unknown,
): RequestHandler<Params> {
  return async (request, response) => {
    const result = await handler(request);
    response.status(status).json(successResponse(status, result));
  };
}
