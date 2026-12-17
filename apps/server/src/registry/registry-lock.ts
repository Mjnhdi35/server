import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants.js';

export type RegistryLockClient = Pick<Redis, 'set' | 'eval'>;

export const REGISTRY_CHANGESET_LOCK = {
  key: 'registry:changesets',
  ttlMs: 60_000,
} as const;

export type LockOutcome<T> =
  { readonly status: 'ran'; readonly value: T } | { readonly status: 'busy' };

const RELEASE_SCRIPT = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('del', KEYS[1])
end
return 0
`;

@Injectable()
export class RegistryLock {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RegistryLockClient,
  ) {}

  async runExclusive<T>(
    key: string,
    ttlMs: number,
    work: () => Promise<T>,
  ): Promise<LockOutcome<T>> {
    const token = randomUUID();
    const acquired = await this.redis.set(key, token, 'PX', ttlMs, 'NX');
    if (acquired !== 'OK') {
      return { status: 'busy' };
    }
    try {
      return { status: 'ran', value: await work() };
    } finally {
      await this.redis.eval(RELEASE_SCRIPT, 1, key, token);
    }
  }
}
