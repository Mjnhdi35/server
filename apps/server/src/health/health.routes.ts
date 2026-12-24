import { Router } from 'express';
import { HttpError } from '../common/errors/http-error.js';
import { respond } from '../http/respond.js';
import type { RedisService } from '../redis/redis.service.js';
import type { Knex } from 'knex';

export type HealthRouterDependencies = {
  readonly knex: Knex;
  readonly redis: RedisService;
};

type ProbeName = 'database' | 'redis';

/** Health bodies keep the shape of the earlier terminus responses: `info` and `details` per dependency. */
export function healthRouter({
  knex,
  redis,
}: HealthRouterDependencies): Router {
  const router = Router();
  router.get(
    '/health',
    respond(200, () => ({ status: 'ok', info: {}, error: {}, details: {} })),
  );
  router.get(
    '/ready',
    respond(200, async () => {
      const probes: ReadonlyArray<
        readonly [ProbeName, () => Promise<unknown>]
      > = [
        ['database', () => knex.raw('select 1')],
        ['redis', () => redis.ping()],
      ];
      const results = await Promise.all(
        probes.map(async ([name, ping]) => [name, await isUp(ping)] as const),
      );
      if (results.some(([, up]) => !up)) {
        throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'Service unavailable');
      }
      const up = { status: 'up' };
      return {
        status: 'ok',
        info: { database: up, redis: up },
        error: {},
        details: { database: up, redis: up },
      };
    }),
  );
  return router;
}

async function isUp(ping: () => Promise<unknown>): Promise<boolean> {
  try {
    await ping();
    return true;
  } catch {
    return false;
  }
}
