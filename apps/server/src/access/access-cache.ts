import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from '@monorepo/validation';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import type { Access } from './table-action.js';

const ACCESS_CACHE_TTL_SECONDS = 60;

const accessSchema = z.object({
  isAdmin: z.boolean(),
  grants: z.array(z.string()),
});

const cacheKey = (userId: string): string => `perm:${userId}`;

@Injectable()
export class AccessCache {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get(userId: string): Promise<Access | undefined> {
    const text = await this.redis.get(cacheKey(userId));
    if (text === null) {
      return undefined;
    }
    const result = accessSchema.safeParse(JSON.parse(text));
    return result.success ? result.data : undefined;
  }

  async set(userId: string, access: Access): Promise<void> {
    await this.redis.set(
      cacheKey(userId),
      JSON.stringify(access),
      'EX',
      ACCESS_CACHE_TTL_SECONDS,
    );
  }

  async delete(userIds: readonly string[]): Promise<void> {
    if (userIds.length === 0) {
      return;
    }
    await this.redis.del(userIds.map(cacheKey));
  }
}
