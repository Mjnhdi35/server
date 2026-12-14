import { RegistryCache } from '../../src/registry/registry-cache.js';
import { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import { RegistryLock } from '../../src/registry/registry-lock.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import { RecordsRepository } from '../../src/records/records.repository.js';
import { RecordsService } from '../../src/records/records.service.js';
import { SchemaService } from '../../src/schema/schema.service.js';
import {
  connectRegistryTestDatabase,
  loadTestEnvironment,
  resetRegistryWithSystemTables,
} from '../registry/support/registry-database.js';

const applied = { dryRun: false };

describe('records service against MySQL (integration)', () => {
  let dataSource: DataSource;
  let redis: Redis;
  let schema: SchemaService;
  let records: RecordsService;

  beforeAll(async () => {
    const env = await loadTestEnvironment();
    dataSource = await connectRegistryTestDatabase();
    redis = new Redis(env.REDIS_URL);
    const registry = new RegistryRepository(dataSource);
    const cache = new RegistryCache(redis);
    schema = new SchemaService(
      registry,
      new RegistryChangesetEngine(dataSource, registry),
      new RegistryLock(redis),
      cache,
    );
    records = new RecordsService(
      registry,
      new RecordsRepository(dataSource),
      cache,
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
    await redis.quit();
  });

  beforeEach(async () => {
    await resetRegistryWithSystemTables(dataSource);
    await schema.createTable(
      {
        name: 'books',
        description: null,
        columns: [
          { name: 'title', type: 'string', isRequired: true, isUnique: false },
          {
            name: 'pages',
            type: 'integer',
            isRequired: false,
            isUnique: false,
          },
          {
            name: 'owner_id',
            type: 'bigint',
            isRequired: false,
            isUnique: false,
          },
          {
            name: 'published',
            type: 'boolean',
            isRequired: false,
            isUnique: false,
          },
          { name: 'isbn', type: 'string', isRequired: false, isUnique: true },
        ],
      },
      applied,
    );
  });

  it('creates a record and reads back typed values: bigint as a string, boolean as a boolean', async () => {
    const created = await records.create('books', {
      title: 'Dune',
      pages: 412,
      owner_id: '9007199254740993',
      published: true,
      isbn: null,
    });

    expect(created).toEqual({
      id: expect.any(String),
      title: 'Dune',
      pages: 412,
      owner_id: '9007199254740993',
      published: true,
      isbn: null,
    });
    expect(typeof created['id']).toBe('string');
    expect(typeof created['pages']).toBe('number');
    expect(created['published']).toBe(true);
  });

  it('reads a stored record by id and answers not found for a missing id', async () => {
    const created = await records.create('books', { title: 'Dune' });
    const id = String(created['id']);

    expect(await records.get('books', id)).toEqual(created);
    await expect(records.get('books', '999999')).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
      status: 404,
    });
  });

  it('rejects a record without a required field, an unknown field, or a number for a bigint', async () => {
    await expect(records.create('books', { pages: 1 })).rejects.toMatchObject({
      code: 'INVALID_RECORD',
      status: 422,
    });
    await expect(
      records.create('books', { title: 'x', colour: 'red' }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD', status: 422 });
    await expect(
      records.create('books', { title: 'x', owner_id: 5 }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD', status: 422 });
  });

  it('updates only the given fields and reads a null back', async () => {
    const created = await records.create('books', {
      title: 'Dune',
      pages: 412,
      published: true,
    });
    const id = String(created['id']);

    const updated = await records.update('books', id, {
      pages: null,
      published: false,
    });

    expect(updated).toMatchObject({
      title: 'Dune',
      pages: null,
      published: false,
    });
  });

  it('deletes a record, then answers not found for it', async () => {
    const created = await records.create('books', { title: 'Dune' });
    const id = String(created['id']);

    await records.remove('books', id);

    await expect(records.get('books', id)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
    });
    await expect(records.remove('books', id)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
      status: 404,
    });
  });

  it('refuses a duplicate of a unique column with 409', async () => {
    await records.create('books', { title: 'Dune', isbn: '978-1' });

    await expect(
      records.create('books', { title: 'Dune II', isbn: '978-1' }),
    ).rejects.toMatchObject({
      code: 'DUPLICATE_RECORD',
      status: 409,
    });
  });

  it('pages by id with a cursor and ends with a null cursor', async () => {
    for (const title of ['a', 'b', 'c', 'd', 'e']) {
      await records.create('books', { title });
    }

    const first = await records.list('books', { limit: '2' });
    const second = await records.list('books', {
      limit: '2',
      after: first.nextCursor ?? undefined,
    });
    const third = await records.list('books', {
      limit: '2',
      after: second.nextCursor ?? undefined,
    });

    expect(first.items.map((row) => row['title'])).toEqual(['a', 'b']);
    expect(second.items.map((row) => row['title'])).toEqual(['c', 'd']);
    expect(third.items.map((row) => row['title'])).toEqual(['e']);
    expect(third.nextCursor).toBeNull();
  });

  it('filters by one column with a value parsed to that column type', async () => {
    await records.create('books', { title: 'Dune', published: true });
    await records.create('books', { title: 'Draft', published: false });

    const page = await records.list('books', { filter: { published: 'true' } });

    expect(page.items.map((row) => row['title'])).toEqual(['Dune']);
  });

  it('rejects a filter on a column that does not exist, and a limit above the maximum', async () => {
    await expect(
      records.list('books', { filter: { colour: 'red' } }),
    ).rejects.toMatchObject({ code: 'INVALID_QUERY', status: 422 });
    await expect(records.list('books', { limit: '500' })).rejects.toMatchObject(
      { code: 'INVALID_QUERY', status: 422 },
    );
  });

  it('accepts a column added after the table was cached, because the change drops the cached copy', async () => {
    await records.list('books', {});
    await schema.addColumn(
      'books',
      { name: 'note', type: 'text', isRequired: false, isUnique: false },
      applied,
    );

    const created = await records.create('books', {
      title: 'Dune',
      note: 'classic',
    });

    expect(created['note']).toBe('classic');
  });

  it('answers not found for a table that is not registered', async () => {
    await expect(records.list('missing', {})).rejects.toMatchObject({
      code: 'TABLE_NOT_FOUND',
      status: 404,
    });
  });
});
