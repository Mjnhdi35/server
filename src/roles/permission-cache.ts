import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import { PERMISSION_NAMES, type PermissionName } from './roles.constants.js';

const PERMISSION_CACHE_TTL_SECONDS = 60;

const cachedNamesSchema = z.array(z.enum(PERMISSION_NAMES));

const cacheKey = (userId: string): string => `perm:${userId}`;

@Injectable()
export class PermissionCache {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get(userId: string): Promise<PermissionName[] | undefined> {
    const text = await this.redis.get(cacheKey(userId));
    if (text === null) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(text);
    const result = cachedNamesSchema.safeParse(parsed);
    return result.success ? result.data : undefined;
  }

  async set(userId: string, names: readonly PermissionName[]): Promise<void> {
    await this.redis.set(
      cacheKey(userId),
      JSON.stringify(names),
      'EX',
      PERMISSION_CACHE_TTL_SECONDS,
    );
  }

  async delete(userIds: readonly string[]): Promise<void> {
    if (userIds.length === 0) {
      return;
    }
    await this.redis.del(userIds.map(cacheKey));
  }
}
