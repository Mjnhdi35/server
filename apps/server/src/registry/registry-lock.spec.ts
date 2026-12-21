import { RegistryLock } from './registry-lock.js';

function redisWith(setResult: 'OK' | null) {
  return {
    set: vi.fn().mockResolvedValue(setResult),
    eval: vi.fn().mockResolvedValue(1),
  };
}

describe('RegistryLock', () => {
  it('runs the work and reports its value when the lock is free', async () => {
    const lock = new RegistryLock(redisWith('OK'));

    const outcome = await lock.runExclusive('registry:changesets', 30_000, () =>
      Promise.resolve(42),
    );

    expect(outcome).toEqual({ status: 'ran', value: 42 });
  });

  it('takes the lock with a token and a time limit, only if the key is absent', async () => {
    const redis = redisWith('OK');
    const lock = new RegistryLock(redis);

    await lock.runExclusive('registry:changesets', 30_000, () =>
      Promise.resolve(null),
    );

    expect(redis.set).toHaveBeenCalledWith(
      'registry:changesets',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      'PX',
      30_000,
      'NX',
    );
  });

  it('does not run the work when another instance holds the lock', async () => {
    const lock = new RegistryLock(redisWith(null));
    const work = vi.fn(() => Promise.resolve(1));

    const outcome = await lock.runExclusive(
      'registry:changesets',
      30_000,
      work,
    );

    expect(outcome).toEqual({ status: 'busy' });
    expect(work).not.toHaveBeenCalled();
  });

  it('releases the lock with the same token after the work finishes', async () => {
    const redis = redisWith('OK');
    const lock = new RegistryLock(redis);

    await lock.runExclusive('registry:changesets', 30_000, () =>
      Promise.resolve(1),
    );

    const token: unknown = redis.set.mock.calls[0]?.[1];
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('del', KEYS[1])"),
      1,
      'registry:changesets',
      token,
    );
  });

  it('releases the lock and rethrows when the work fails', async () => {
    const redis = redisWith('OK');
    const lock = new RegistryLock(redis);

    await expect(
      lock.runExclusive('registry:changesets', 30_000, () =>
        Promise.reject(new Error('change failed')),
      ),
    ).rejects.toThrow('change failed');
    expect(redis.eval).toHaveBeenCalledOnce();
  });
});
