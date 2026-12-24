import { asFunction, createContainer } from 'awilix';
import type { Env } from '../config/env.schema.js';
import { coreRegistrations, type CoreCradle } from '../core/container.js';
import {
  redisRateLimitStore,
  type RateLimitStore,
} from '../http/rate-limit.js';
import { RedisService } from '../redis/redis.service.js';

export type AppCradle = CoreCradle & {
  rateLimits: RateLimitStore;
  redisService: RedisService;
};

/** The whole application: the core, then the HTTP layer's services. `dispose` closes what was opened. */
export function createAppContainer(env: Env) {
  const container = createContainer<AppCradle>({ strict: true });
  container.register({
    ...coreRegistrations(env),
    rateLimits: asFunction(({ redis }: AppCradle) =>
      redisRateLimitStore(redis),
    ).singleton(),
    redisService: asFunction(
      ({ redis }: AppCradle) => new RedisService(redis),
    ).singleton(),
  });
  return container;
}
