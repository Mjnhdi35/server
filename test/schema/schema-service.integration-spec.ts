import { RegistryCache } from '../../src/registry/registry-cache.js';
import type { MockInstance } from 'vitest';
import { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { BusinessError } from '../../src/common/errors/business-error.js';
import { RegistryChangesetEngine } from '../../src/registry/changeset-engine.js';
import {
  REGISTRY_CHANGESET_LOCK,
  RegistryLock,
} from '../../src/registry/registry-lock.js';
import { RegistryRepository } from '../../src/registry/registry.repository.js';
import { SchemaService } from '../../src/schema/schema.service.js';
import {
  connectRegistryTestDatabase,
  loadTestEnvironment,
  resetRegistryWithSystemTables,
  tableNames,
} from '../registry/support/registry-database.js';

const applied = { dryRun: false };
const preview = { dryRun: true };

describe('schema service against MySQL and Redis (integration)', () => {
  let dataSource: DataSource;
  let redis: Redis;
  let service: SchemaService;
  let lock: RegistryLock;
  let runExclusive: MockInstance<RegistryLock['runExclusive']>;

  beforeAll(async () => {
    const env = await loadTestEnvironment();
    dataSource = await connectRegistryTestDatabase();
    redis = new Redis(env.REDIS_URL);
    lock = new RegistryLock(redis);
    runExclusive = vi.spyOn(lock, 'runExclusive');
    const repository = new RegistryRepository(dataSource);
    service = new SchemaService(
      repository,
      new RegistryChangesetEngine(dataSource, repository),
      lock,
      new RegistryCache(redis),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
    await redis.quit();
  });

  beforeEach(async () => {
    await resetRegistryWithSystemTables(dataSource);
  });

  it('creates a table with an id key and the requested columns, and reports the result', async () => {
    const result = await service.createTable(
      {
        name: 'books',
        description: 'Books',
        columns: [
          { name: 'title', type: 'string', isRequired: true, isUnique: false },
        ],
      },
      applied,
    );

    expect(result.status).toBe('applied');
    if (result.status !== 'applied') throw new Error('expected applied');
    expect(result.table).toMatchObject({
      name: 'books',
      description: 'Books',
      version: 1,
    });
    expect(result.table.columns.map((column) => column.name)).toEqual([
      'id',
      'title',
    ]);
    expect(result.table.columns[0]).toMatchObject({
      type: 'bigint',
      isPrimaryKey: true,
      isAutoIncrement: true,
    });
    const physical: { count: string }[] = await dataSource.query(
      "SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'books'",
    );
    expect(physical[0]?.count).toBe('1');
  });

  it('returns the registry id of the new row, whose name is the name of the physical table', async () => {
    const result = await service.createTable(
      { name: 'book', description: null, columns: [] },
      applied,
    );

    if (result.status !== 'applied') throw new Error('expected applied');
    const rows: { id: string; name: string }[] = await dataSource.query(
      'SELECT CAST(id AS CHAR) AS id, name FROM table_registry WHERE name = ?',
      ['book'],
    );
    expect(rows).toEqual([{ id: result.table.id, name: 'book' }]);
    expect(await tableNames(dataSource)).toContain('book');
  });

  it('refuses a name that belongs to a table outside the registry, and logs no changeset', async () => {
    await dataSource.query('CREATE TABLE users (id int)');

    await expect(
      service.createTable(
        { name: 'users', description: null, columns: [] },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'TABLE_NAME_TAKEN', status: 409 });
    expect(await dataSource.query('SELECT name FROM changeset_log')).toEqual(
      [],
    );
  });

  it('refuses to change a system table', async () => {
    await expect(
      service.addColumn(
        'table_registry',
        { name: 'note', type: 'string', isRequired: false, isUnique: false },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'SYSTEM_TABLE', status: 403 });
  });

  it('plans a change from the registry as it is once the lock is held', async () => {
    await service.createTable(
      { name: 'books', description: null, columns: [] },
      applied,
    );
    const column = (name: string) => ({
      name,
      type: 'string' as const,
      isRequired: false,
      isUnique: false,
    });
    runExclusive.mockImplementationOnce(async (key, ttlMs, work) => {
      await service.addColumn('books', column('isbn'), applied);
      return new RegistryLock(redis).runExclusive(key, ttlMs, work);
    });

    await service.addColumn('books', column('pages'), applied);

    const registered = await service.getTable('books');
    const physical: { Field: string }[] = await dataSource.query(
      'SHOW COLUMNS FROM books',
    );
    expect(registered.columns.map((item) => item.name)).toEqual([
      'id',
      'isbn',
      'pages',
    ]);
    expect(physical.map((item) => item.Field)).toEqual(['id', 'isbn', 'pages']);
  });

  it('returns the DDL of a dry run and changes nothing', async () => {
    const result = await service.createTable(
      { name: 'books', description: null, columns: [] },
      preview,
    );

    expect(result.status).toBe('preview');
    if (result.status !== 'preview') throw new Error('expected preview');
    expect(result.statements.join('\n')).toContain('CREATE TABLE `books`');
    expect(
      (await service.listTables()).map((table) => table.name),
    ).not.toContain('books');
    await expect(service.getTable('books')).rejects.toMatchObject({
      code: 'TABLE_NOT_FOUND',
      status: 404,
    });
  });

  it('refuses to create a table that already exists', async () => {
    await service.createTable(
      { name: 'books', description: null, columns: [] },
      applied,
    );

    await expect(
      service.createTable(
        { name: 'books', description: null, columns: [] },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'TABLE_EXISTS', status: 409 });
  });

  it('adds a column, bumps the version, and keeps the existing columns', async () => {
    await service.createTable(
      { name: 'books', description: null, columns: [] },
      applied,
    );

    const result = await service.addColumn(
      'books',
      { name: 'pages', type: 'integer', isRequired: false, isUnique: false },
      applied,
    );

    expect(result.status).toBe('applied');
    if (result.status !== 'applied') throw new Error('expected applied');
    expect(result.table.version).toBe(2);
    expect(result.table.columns.map((column) => column.name)).toEqual([
      'id',
      'pages',
    ]);
  });

  it('refuses to add a column that already exists', async () => {
    await service.createTable(
      {
        name: 'books',
        description: null,
        columns: [
          { name: 'title', type: 'string', isRequired: false, isUnique: false },
        ],
      },
      applied,
    );

    await expect(
      service.addColumn(
        'books',
        { name: 'title', type: 'string', isRequired: false, isUnique: false },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'COLUMN_EXISTS', status: 409 });
  });

  it('reports an unknown table when adding a column', async () => {
    await expect(
      service.addColumn(
        'missing',
        { name: 'x', type: 'string', isRequired: false, isUnique: false },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'TABLE_NOT_FOUND', status: 404 });
  });

  it('rejects a table name that is not snake_case as an invalid definition', async () => {
    await expect(
      service.createTable(
        { name: 'Books', description: null, columns: [] },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_DEFINITION', status: 422 });
  });

  it('rejects a user column named id, which the table already has', async () => {
    await expect(
      service.createTable(
        {
          name: 'books',
          description: null,
          columns: [
            { name: 'id', type: 'string', isRequired: false, isUnique: false },
          ],
        },
        applied,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_DEFINITION', status: 422 });
  });

  it('refuses a schema change while another instance holds the changeset lock', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const attemptsBefore = runExclusive.mock.calls.length;
    const running = new RegistryLock(redis).runExclusive(
      REGISTRY_CHANGESET_LOCK.key,
      10_000,
      () => held,
    );
    await vi.waitFor(async () =>
      expect(await redis.exists(REGISTRY_CHANGESET_LOCK.key)).toBe(1),
    );

    const attempt = service
      .createTable({ name: 'books', description: null, columns: [] }, applied)
      .catch((error: unknown) => error);
    await vi.waitFor(() =>
      expect(runExclusive.mock.calls.length).toBe(attemptsBefore + 1),
    );
    release();
    const outcome = await attempt;
    await running;

    expect(outcome).toBeInstanceOf(BusinessError);
    expect(outcome).toMatchObject({
      code: 'SCHEMA_CHANGE_IN_PROGRESS',
      status: 409,
    });
  });
});
