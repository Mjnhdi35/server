import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Redis } from 'ioredis';
import { z } from '@monorepo/validation';
import { httpErrors } from '../common/errors/http-error.js';

/** Counts a hit and blocks the key once it passes the limit; all in one script, so concurrent requests agree. */
const INCREMENT_SCRIPT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  return { 0, 0, 1, blockTtl }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if hits <= tonumber(ARGV[2]) then
  return { hits, ttl, 0, 0 }
end
local blockDuration = tonumber(ARGV[3])
if blockDuration > 0 then
  redis.call('SET', KEYS[2], '1', 'PX', blockDuration)
  return { hits, ttl, 1, blockDuration }
end
return { hits, ttl, 1, ttl }
`;

const incrementResultSchema = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);

export type RateLimit = {
  readonly name: string;
  readonly limit: number;
  readonly ttlMs: number;
  readonly blockMs: number;
};

export type RateLimitStore = {
  readonly increment: (
    key: string,
    limit: RateLimit,
  ) => Promise<{ blocked: boolean; retryAfterMs: number }>;
};

export function redisRateLimitStore(redis: Redis): RateLimitStore {
  return {
    async increment(key, limit) {
      const result = await redis.eval(
        INCREMENT_SCRIPT,
        2,
        `throttle:${limit.name}:${key}`,
        `throttle:${limit.name}:${key}:blocked`,
        limit.ttlMs,
        limit.limit,
        limit.blockMs,
      );
      const [, timeToExpire, blocked, timeToBlockExpire] =
        incrementResultSchema.parse(result);
      return {
        blocked: blocked === 1,
        retryAfterMs: blocked === 1 ? timeToBlockExpire : timeToExpire,
      };
    },
  };
}

/** Answers 429 with `Retry-After` once a client passes the limit for a route. */
export function rateLimit(
  store: RateLimitStore,
  limit: RateLimit,
): RequestHandler {
  return async (request: Request, response: Response, next: NextFunction) => {
    const { blocked, retryAfterMs } = await store.increment(
      clientKey(request),
      limit,
    );
    if (!blocked) {
      next();
      return;
    }
    response.setHeader('Retry-After', Math.ceil(retryAfterMs / 1000));
    next(httpErrors.tooManyRequests());
  };
}

function clientKey(request: Request): string {
  return request.ip ?? 'unknown';
}
