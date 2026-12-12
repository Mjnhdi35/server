import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly redis: RedisService,
    private readonly indicators: HealthIndicatorService,
  ) {}

  async pingCheck<TKey extends string>(
    key: TKey,
  ): Promise<HealthIndicatorResult<TKey>> {
    const session = this.indicators.check(key);
    try {
      await this.redis.ping();
      return session.up();
    } catch {
      return session.down('Redis is unreachable');
    }
  }
}
