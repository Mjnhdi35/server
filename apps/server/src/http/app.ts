import express, {
  type ErrorRequestHandler,
  type Express,
  type Router,
} from 'express';
import { classifyError } from '../common/filters/error-response.js';
import { httpErrors } from '../common/errors/http-error.js';
import { rateLimit, type RateLimitStore } from './rate-limit.js';

/** Every route that has no limit of its own shares this one, counted per client. */
const DEFAULT_LIMIT = {
  name: 'default',
  limit: 100,
  ttlMs: 60_000,
  blockMs: 0,
};

export type HttpAppDependencies = {
  readonly routers: readonly Router[];
  readonly rateLimits: RateLimitStore;
};

export function createHttpApp({
  routers,
  rateLimits,
}: HttpAppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'extended');
  app.use(rateLimit(rateLimits, DEFAULT_LIMIT));
  app.use(express.json());
  for (const router of routers) {
    app.use(router);
  }
  app.use((request, _response, next) => {
    next(httpErrors.notFound(`Cannot ${request.method} ${request.path}`));
  });
  app.use(errorHandler);
  return app;
}

const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const { kind, statusCode, body } = classifyError(error);
  if (kind === 'system') {
    console.error(error instanceof Error ? error.stack : error);
  }
  response.status(statusCode).json(body);
};
