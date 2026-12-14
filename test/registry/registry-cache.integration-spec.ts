import { Redis } from 'ioredis';
import { RegistryCache } from '../../src/registry/registry-cache.js';
import type { RegisteredTable } from '../../src/registry/table-definition.js';
import { loadTestEnvironment } from './support/registry-database.js';

const books: RegisteredTable = {
  name: 'books',
  description: null,
  isSystem: false,
  version: 1,
  columns: [],
};

describe('registry cache across two instances (integration)', () => {
  let writer: Redis;
  let reader: Redis;
  let writerCache: RegistryCache;
  let readerCache: RegistryCache;

  beforeAll(async () => {
    const env = await loadTestEnvironment();
    writer = new Redis(env.REDIS_URL);
    reader = new Redis(env.REDIS_URL);
    writerCache = new RegistryCache(writer);
    readerCache = new RegistryCache(reader);
    await readerCache.onModuleInit();
  });

  afterAll(async () => {
    await readerCache.onModuleDestroy();
    await writer.quit();
    await reader.quit();
  });

  it('drops the entry on the other instance after a change is announced', async () => {
    const load = vi.fn().mockResolvedValue(books);
    await readerCache.getTable('books', load);
    await readerCache.getTable('books', load);
    expect(load).toHaveBeenCalledTimes(1);

    await writerCache.invalidate(['books']);

    await vi.waitFor(async () => {
      await readerCache.getTable('books', load);
      expect(load.mock.calls.length).toBe(2);
    });
  });
});
