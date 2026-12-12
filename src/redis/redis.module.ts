import { Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { envSchema } from '../config/env.schema.js';
import { REDIS_CLIENT } from './redis.constants.js';
import { RedisService } from './redis.service.js';

@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: (): Redis =>
        new Redis(envSchema.parse(process.env).REDIS_URL),
    },
    RedisService,
  ],
  exports: [RedisService, REDIS_CLIENT],
})
export class RedisModule {}
