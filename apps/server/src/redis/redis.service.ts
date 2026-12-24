import type { Redis } from 'ioredis';

export type RedisConnection = Pick<Redis, 'ping' | 'quit'>;

const PING_TIMEOUT_MS = 1000;

export class RedisService {
  constructor(private readonly connection: RedisConnection) {}

  async ping(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Redis ping timed out')),
        PING_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([this.connection.ping(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    await this.connection.quit();
  }
}
