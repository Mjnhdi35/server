import { HealthIndicatorService } from '@nestjs/terminus';
import { describe, expect, it, vi } from 'vitest';
import { RedisService } from '../redis/redis.service.js';
import { RedisHealthIndicator } from './redis.health-indicator.js';

function indicatorWith(ping: () => Promise<'PONG'>): RedisHealthIndicator {
  const redis = new RedisService({
    ping: vi.fn(ping),
    quit: vi.fn().mockResolvedValue('OK'),
  });
  return new RedisHealthIndicator(redis, new HealthIndicatorService());
}

describe('RedisHealthIndicator', () => {
  it('reports redis as up when it answers a ping', async () => {
    const indicator = indicatorWith(() => Promise.resolve('PONG'));

    await expect(indicator.pingCheck('redis')).resolves.toEqual({
      redis: { status: 'up' },
    });
  });

  it('reports redis as down without exposing the connection error', async () => {
    const indicator = indicatorWith(() =>
      Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:6379')),
    );

    const result = await indicator.pingCheck('redis');

    expect(result.redis.status).toBe('down');
    expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
  });
});
