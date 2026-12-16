import {
  columnNames,
  connectRegistry,
  createServices,
  createTableInDatabase,
  disconnect,
  idOf,
  resetRegistry,
  tableNames,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

describe('registry rows describe tables made by migrations (integration)', () => {
  let context: RegistryTestContext;
  let records: RegistryTestContext['records'];

  beforeAll(async () => {
    context = await connectRegistry();
    records = context.records;
  });

  afterAll(async () => {
    await disconnect(context);
  });

  beforeEach(async () => {
    await resetRegistry(context);
  });

  const registerTable = async (name: string): Promise<string> =>
    idOf(await records.create('table_registry', { name }));

  const registerColumn = async (
    tableId: string,
    column: Record<string, unknown>,
  ): Promise<string> =>
    idOf(
      await records.create('column_registry', {
        table_id: tableId,
        column_type: 'string',
        ...column,
      }),
    );

  it('registers an existing table and column without changing the database', async () => {
    await createTableInDatabase(context.knex, 'book', (table) => {
      table.string('title', 255).notNullable();
    });
    const tablesBefore = await tableNames(context.knex);

    const id = await registerTable('book');
    await registerColumn(id, { name: 'title', is_required: true });

    expect(await tableNames(context.knex)).toEqual(tablesBefore);
    expect(await columnNames(context.knex, 'book')).toEqual(['id', 'title']);
    expect(await records.get('table_registry', id)).toMatchObject({
      name: 'book',
      version: 2,
    });
    expect(await records.create('book', { title: 'Dune' })).toEqual({
      id: '1',
      title: 'Dune',
    });
  });

  it('refuses a table or a column that no migration has created', async () => {
    await createTableInDatabase(context.knex, 'book');
    const bookId = await registerTable('book');

    await expect(registerTable('missing')).rejects.toMatchObject({
      code: 'TABLE_NOT_IN_DATABASE',
      status: 422,
    });
    await expect(
      records.create('table_registry', {
        name: 'other',
        columns: [{ name: 'title', column_type: 'string' }],
      }),
    ).rejects.toMatchObject({ code: 'TABLE_NOT_IN_DATABASE', status: 422 });
    await expect(
      registerColumn(bookId, { name: 'title' }),
    ).rejects.toMatchObject({ code: 'COLUMN_NOT_IN_DATABASE', status: 422 });
    expect(await tableNames(context.knex)).not.toContain('missing');
  });

  it('refuses to register a table twice', async () => {
    await createTableInDatabase(context.knex, 'book');
    await registerTable('book');

    await expect(registerTable('book')).rejects.toMatchObject({
      code: 'TABLE_EXISTS',
      status: 409,
    });
  });

  it('follows a table and a column that a migration has renamed', async () => {
    await createTableInDatabase(context.knex, 'book', (table) => {
      table.string('title', 255);
    });
    const bookId = await registerTable('book');
    const columnId = await registerColumn(bookId, { name: 'title' });
    await records.create('book', { title: 'Dune' });
    await context.knex.schema.renameTable('book', 'novel');
    await context.knex.schema.alterTable('novel', (table) => {
      table.renameColumn('title', 'heading');
    });

    await records.update('table_registry', bookId, { name: 'novel' });
    await records.update('column_registry', columnId, { name: 'heading' });

    expect((await records.list('novel', {})).items).toEqual([
      { id: '1', heading: 'Dune' },
    ]);
  });

  it('removes only the registry rows and keeps the table and its records', async () => {
    await createTableInDatabase(context.knex, 'book', (table) => {
      table.string('title', 255);
    });
    const id = await registerTable('book');
    const columnId = await registerColumn(id, { name: 'title' });
    await records.create('book', { title: 'Dune' });

    await records.remove('column_registry', columnId);
    await records.remove('table_registry', id);

    expect(await columnNames(context.knex, 'book')).toEqual(['id', 'title']);
    expect(await context.knex('book').pluck('title')).toEqual(['Dune']);
    await expect(records.list('book', {})).rejects.toMatchObject({
      code: 'TABLE_NOT_FOUND',
    });
  });

  it('removes a referenced table only after its relation and the column that holds the key', async () => {
    await createTableInDatabase(context.knex, 'author');
    await createTableInDatabase(context.knex, 'book', (table) => {
      table
        .bigInteger('author_id')
        .unsigned()
        .references('id')
        .inTable('author');
    });
    const authorId = await registerTable('author');
    const columnId = await registerColumn(await registerTable('book'), {
      name: 'author_id',
      column_type: 'bigint',
    });
    const relationId = idOf(
      await records.create('relation_registry', {
        many_table: 'book',
        many_column: 'author_id',
        one_table: 'author',
      }),
    );
    const referenced = { code: 'TABLE_REFERENCED', status: 409 };

    await expect(
      records.remove('table_registry', authorId),
    ).rejects.toMatchObject(referenced);
    await expect(
      records.remove('column_registry', columnId),
    ).rejects.toMatchObject(referenced);
    await records.remove('relation_registry', relationId);
    await records.remove('column_registry', columnId);
    await records.remove('table_registry', authorId);

    expect((await context.store.get()).has('author')).toBe(false);
  });

  it('refuses to change system tables and primary keys', async () => {
    const refused = { code: 'SYSTEM_TABLE', status: 403 };
    await createTableInDatabase(context.knex, 'book');
    const system = (await context.store.get()).get('table_registry');
    const bookId = await registerTable('book');
    const book = (await context.store.get()).get('book');
    if (system === undefined || book === undefined) {
      throw new Error('tables are missing');
    }

    await expect(
      records.update('table_registry', system.id, { name: 'renamed' }),
    ).rejects.toMatchObject(refused);
    await expect(
      records.remove('table_registry', system.id),
    ).rejects.toMatchObject(refused);
    await expect(
      registerColumn(system.id, { name: 'note' }),
    ).rejects.toMatchObject(refused);
    await expect(
      records.create('changeset_log', { name: 'x', operations: '[]' }),
    ).rejects.toMatchObject(refused);
    await expect(
      records.remove('column_registry', book.columns[0]?.id ?? ''),
    ).rejects.toMatchObject({ code: 'PRIMARY_KEY_COLUMN', status: 409 });
    expect(await records.get('table_registry', bookId)).toBeDefined();
  });

  it('records each registry change in changeset_log', async () => {
    await createTableInDatabase(context.knex, 'book');

    await registerTable('book');

    expect(
      await context.knex('changeset_log').orderBy('id').pluck('name'),
    ).toEqual([
      expect.stringMatching(/^bootstrap:/),
      expect.stringMatching(/^createTable:/),
    ]);
  });

  it('shows a change to another running instance', async () => {
    await createTableInDatabase(context.knex, 'book');
    const other = createServices(context.knex, context.redis);
    await other.store.onModuleInit();
    try {
      await other.records.list('table_registry', {});

      await registerTable('book');

      await vi.waitFor(async () =>
        expect(await other.records.list('book', {})).toEqual({
          items: [],
          nextCursor: null,
        }),
      );
    } finally {
      await other.store.onModuleDestroy();
    }
  });

  it('runs one registry change at a time', async () => {
    const names = ['a', 'b', 'c', 'd'];
    await createTableInDatabase(context.knex, 'book', (table) => {
      for (const name of names) {
        table.string(name, 255);
      }
    });
    const id = await registerTable('book');

    const outcomes = await Promise.allSettled(
      names.map((name) => registerColumn(id, { name })),
    );

    const refused = outcomes.filter((result) => result.status === 'rejected');
    expect(refused.length).toBeLessThan(4);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: 'SCHEMA_CHANGE_IN_PROGRESS' });
    }
    const positions = (await context.store.load())
      .get('book')
      ?.columns.map(({ position }) => position);
    expect(positions).toEqual(positions?.map((_, index) => index));
  });
});
