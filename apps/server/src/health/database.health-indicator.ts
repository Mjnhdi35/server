import { Inject, Injectable } from '@nestjs/common';
import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import type { Knex } from 'knex';
import { KNEX } from '../database/knex.js';

@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    @Inject(KNEX) private readonly knex: Knex,
    private readonly indicators: HealthIndicatorService,
  ) {}

  async pingCheck<TKey extends string>(
    key: TKey,
  ): Promise<HealthIndicatorResult<TKey>> {
    const session = this.indicators.check(key);
    try {
      await this.knex.raw('select 1');
      return session.up();
    } catch {
      return session.down('The database is unreachable');
    }
  }
}
