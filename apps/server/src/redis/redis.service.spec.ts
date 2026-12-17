import { describe, expect, it, vi } from 'vitest';
import { RedisService } from './redis.service.js';

function connectionWith(ping: () => Promise<'PONG'>) {
  return { ping: vi.fn(ping), quit: vi.fn().mockResolvedValue('OK') };
}

describe('RedisService', () => {
  it('resolves when the server answers a ping', async () => {
    const service = new RedisService(
      connectionWith(() => Promise.resolve('PONG')),
    );

    await expect(service.ping()).resolves.toBeUndefined();
  });

  it('rejects a ping that the server does not answer within one second', async () => {
    vi.useFakeTimers();
    try {
      const service = new RedisService(
        connectionWith(() => new Promise<'PONG'>(() => {})),
      );

      const outcome = expect(service.ping()).rejects.toThrow(
        'Redis ping timed out',
      );
      await vi.advanceTimersByTimeAsync(1000);

      await outcome;
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes the connection when the application shuts down', async () => {
    const connection = connectionWith(() => Promise.resolve('PONG'));
    const service = new RedisService(connection);

    await service.onModuleDestroy();

    expect(connection.quit).toHaveBeenCalledOnce();
  });
});
