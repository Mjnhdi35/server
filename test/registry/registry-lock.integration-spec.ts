import { Redis } from 'ioredis';
import { RegistryLock } from '../../src/registry/registry-lock.js';
import { loadTestEnvironment } from './support/registry-database.js';

describe('registry lock against Redis (integration)', () => {
  let redis: Redis;
  const key = `registry:test-lock:${process.pid}:${Date.now()}`;

  beforeAll(async () => {
    const env = await loadTestEnvironment();
    redis = new Redis(env.REDIS_URL);
  });

  afterAll(async () => {
    await redis.del(key);
    await redis.quit();
  });

  it('lets one holder run while a second caller is refused, then frees the key on release', async () => {
    const lock = new RegistryLock(redis);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = lock.runExclusive(key, 10_000, () =>
      held.then(() => 'first'),
    );
    await vi.waitFor(async () => expect(await redis.exists(key)).toBe(1));
    const second = await lock.runExclusive(key, 10_000, () =>
      Promise.resolve('second'),
    );
    release();
    const firstOutcome = await first;
    const third = await lock.runExclusive(key, 10_000, () =>
      Promise.resolve('third'),
    );

    expect(second).toEqual({ status: 'busy' });
    expect(firstOutcome).toEqual({ status: 'ran', value: 'first' });
    expect(third).toEqual({ status: 'ran', value: 'third' });
    expect(await redis.exists(key)).toBe(0);
  });
});
