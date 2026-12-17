import { HealthIndicatorService } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { KNEX } from '../database/knex.js';
import { DatabaseHealthIndicator } from './database.health-indicator.js';

async function indicatorWith(
  raw: () => Promise<unknown>,
): Promise<DatabaseHealthIndicator> {
  const moduleRef = await Test.createTestingModule({
    providers: [
      DatabaseHealthIndicator,
      HealthIndicatorService,
      { provide: KNEX, useValue: { raw: vi.fn(raw) } },
    ],
  }).compile();
  return moduleRef.get(DatabaseHealthIndicator);
}

describe('DatabaseHealthIndicator', () => {
  it('reports the database as up when it answers a query', async () => {
    const indicator = await indicatorWith(() => Promise.resolve([]));

    await expect(indicator.pingCheck('database')).resolves.toEqual({
      database: { status: 'up' },
    });
  });

  it('reports the database as down without exposing the connection error', async () => {
    const indicator = await indicatorWith(() =>
      Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:3306')),
    );

    const result = await indicator.pingCheck('database');

    expect(result.database.status).toBe('down');
    expect(JSON.stringify(result)).not.toContain('10.0.0.5');
  });
});
