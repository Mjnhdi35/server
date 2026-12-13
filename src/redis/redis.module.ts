import { Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { envSchema } from '../config/env.schema.js';
import { REDIS_CLIENT } from './redis.constants.js';
import { RedisService } from './redis.service.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: (): Redis =>
        new Redis(envSchema.parse(process.env).REDIS_URL),
    },
    RedisService,
    RedisThrottlerStorage,
  ],
  exports: [RedisService, REDIS_CLIENT, RedisThrottlerStorage],
})
export class RedisModule {}
