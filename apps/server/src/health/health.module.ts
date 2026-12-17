import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { KnexModule } from '../database/knex.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { DatabaseHealthIndicator } from './database.health-indicator.js';
import { HealthController } from './health.controller.js';
import { RedisHealthIndicator } from './redis.health-indicator.js';

@Module({
  imports: [
    TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 1000 }),
    KnexModule,
    RedisModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator, RedisHealthIndicator],
})
export class HealthModule {}
