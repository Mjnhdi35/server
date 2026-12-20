import { Inject, Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import { z } from '@monorepo/validation';
import { REDIS_CLIENT } from './redis.constants.js';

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
local blockDuration = tonumber(ARGV[3])
if hits > tonumber(ARGV[2]) and blockDuration > 0 then
  redis.call('SET', KEYS[2], '1', 'PX', blockDuration)
  return { hits, ttl, 1, blockDuration }
end
return { hits, ttl, 0, 0 }
`;

const incrementResultSchema = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<{
    totalHits: number;
    timeToExpire: number;
    isBlocked: boolean;
    timeToBlockExpire: number;
  }> {
    const result = await this.redis.eval(
      INCREMENT_SCRIPT,
      2,
      `throttle:${key}`,
      `throttle:${key}:blocked`,
      ttl,
      limit,
      blockDuration,
    );
    const [totalHits, timeToExpire, blocked, timeToBlockExpire] =
      incrementResultSchema.parse(result);
    return {
      totalHits,
      timeToExpire,
      isBlocked: blocked === 1,
      timeToBlockExpire,
    };
  }
}
