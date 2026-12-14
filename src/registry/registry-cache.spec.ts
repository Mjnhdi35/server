import { RegistryCache, TABLES_CHANGED_CHANNEL } from './registry-cache.js';
import type { RegisteredTable } from './table-definition.js';

const books: RegisteredTable = {
  name: 'books',
  description: null,
  isSystem: false,
  version: 1,
  columns: [],
};

function fakeRedis() {
  let listener: ((channel: string, message: string) => void) | undefined;
  const subscriber = {
    subscribe: vi.fn().mockResolvedValue(1),
    on: vi.fn(
      (_event: 'message', next: (channel: string, message: string) => void) => {
        listener = next;
        return subscriber;
      },
    ),
    quit: vi.fn().mockResolvedValue('OK'),
  };
  const redis = {
    publish: vi.fn().mockResolvedValue(1),
    duplicate: vi.fn(() => subscriber),
  };
  const deliver = (message: string): void =>
    listener?.(TABLES_CHANGED_CHANNEL, message);
  return { redis, subscriber, deliver };
}

describe('RegistryCache', () => {
  it('loads a table once and serves later reads from memory', async () => {
    const { redis } = fakeRedis();
    const cache = new RegistryCache(redis);
    const load = vi.fn().mockResolvedValue(books);

    await cache.getTable('books', load);
    const second = await cache.getTable('books', load);

    expect(second).toEqual(books);
    expect(load).toHaveBeenCalledOnce();
  });

  it('does not cache a table that is not registered', async () => {
    const { redis } = fakeRedis();
    const cache = new RegistryCache(redis);
    const load = vi.fn().mockResolvedValue(null);

    await cache.getTable('missing', load);
    await cache.getTable('missing', load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('drops the local entry and announces the change on the channel', async () => {
    const { redis } = fakeRedis();
    const cache = new RegistryCache(redis);
    const load = vi.fn().mockResolvedValue(books);
    await cache.getTable('books', load);

    await cache.invalidate(['books']);
    await cache.getTable('books', load);

    expect(load).toHaveBeenCalledTimes(2);
    expect(redis.publish).toHaveBeenCalledWith(
      TABLES_CHANGED_CHANNEL,
      JSON.stringify(['books']),
    );
  });

  it('drops an entry when another instance announces a change to it', async () => {
    const { redis, subscriber, deliver } = fakeRedis();
    const cache = new RegistryCache(redis);
    const load = vi.fn().mockResolvedValue(books);
    await cache.onModuleInit();
    await cache.getTable('books', load);

    deliver(JSON.stringify(['books']));
    await cache.getTable('books', load);

    expect(subscriber.subscribe).toHaveBeenCalledWith(TABLES_CHANGED_CHANNEL);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('ignores a message it cannot read', async () => {
    const { redis, deliver } = fakeRedis();
    const cache = new RegistryCache(redis);
    const load = vi.fn().mockResolvedValue(books);
    await cache.onModuleInit();
    await cache.getTable('books', load);

    deliver('{not json');
    await cache.getTable('books', load);

    expect(load).toHaveBeenCalledOnce();
  });
});
