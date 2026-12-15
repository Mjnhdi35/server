import {
  columnNames,
  connectRegistry,
  createServices,
  disconnect,
  idOf,
  resetRegistry,
  tableNames,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

describe('registry rows drive physical tables (integration)', () => {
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

  const createTable = async (name: string): Promise<string> =>
    idOf(await records.create('table_registry', { name }));

  const createColumn = async (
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

  it('creates the table and its columns', async () => {
    const id = await createTable('book');
    await createColumn(id, { name: 'title', is_required: true });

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

  it('refuses a name that another table uses, registered or not', async () => {
    await createTable('book');
    await context.knex.raw('CREATE TABLE users (id int)');

    await expect(createTable('book')).rejects.toMatchObject({
      code: 'TABLE_EXISTS',
      status: 409,
    });
    await expect(createTable('users')).rejects.toMatchObject({
      code: 'TABLE_NAME_TAKEN',
      status: 409,
    });
  });

  it('renames a table and a column, keeps the records, and frees the old names', async () => {
    const authorId = await createTable('author');
    const bookId = await createTable('book');
    const reference = {
      name: 'author_id',
      column_type: 'bigint',
      reference_table: 'author',
      is_unique: true,
    };
    const columnId = await createColumn(bookId, reference);
    const author = await records.create('author', {});
    await records.create('book', { author_id: author.id });

    await records.update('table_registry', authorId, { name: 'writer' });
    await records.update('table_registry', bookId, { name: 'novel' });
    await records.update('column_registry', columnId, { name: 'writer_id' });

    expect(
      await records.list('novel', { fields: 'writer_id.id' }),
    ).toMatchObject({ items: [{ writer_id: { id: author.id } }] });
    await createTable('author');
    await createColumn(await createTable('book'), reference);
    await createColumn(bookId, reference);
  });

  it('asks for confirmation before it drops a table or a column that holds records', async () => {
    const id = await createTable('book');
    const columnId = await createColumn(id, { name: 'title' });
    await records.create('book', { title: 'Dune' });
    const refused = { code: 'CONFIRMATION_REQUIRED', status: 409 };

    await expect(
      records.remove('column_registry', columnId, undefined),
    ).rejects.toMatchObject(refused);
    await records.remove('column_registry', columnId, 'title');
    expect(await columnNames(context.knex, 'book')).toEqual(['id']);

    await expect(
      records.remove('table_registry', id, 'wrong'),
    ).rejects.toMatchObject(refused);
    await records.remove('table_registry', id, 'book');
    expect(await tableNames(context.knex)).not.toContain('book');
    await expect(records.list('book', {})).rejects.toMatchObject({
      code: 'TABLE_NOT_FOUND',
    });
  });

  it('drops a referenced table only after the column that references it', async () => {
    const authorId = await createTable('author');
    const columnId = await createColumn(await createTable('book'), {
      name: 'author_id',
      column_type: 'bigint',
      reference_table: 'author',
    });

    await expect(
      records.remove('table_registry', authorId, undefined),
    ).rejects.toMatchObject({ code: 'TABLE_REFERENCED', status: 409 });
    await records.remove('column_registry', columnId, undefined);
    await records.remove('table_registry', authorId, undefined);

    expect(await tableNames(context.knex)).not.toContain('author');
  });

  it('refuses to change system tables and primary keys, and to read changeset_log', async () => {
    const refused = { code: 'SYSTEM_TABLE', status: 403 };
    const system = (await context.store.get()).get('table_registry');
    const bookId = await createTable('book');
    const book = (await context.store.get()).get('book');
    if (system === undefined || book === undefined) {
      throw new Error('tables are missing');
    }

    await expect(
      records.update('table_registry', system.id, { name: 'renamed' }),
    ).rejects.toMatchObject(refused);
    await expect(
      records.remove('table_registry', system.id, 'table_registry'),
    ).rejects.toMatchObject(refused);
    await expect(
      createColumn(system.id, { name: 'note' }),
    ).rejects.toMatchObject(refused);
    await expect(records.list('changeset_log', {})).rejects.toMatchObject(
      refused,
    );
    await expect(
      records.remove('column_registry', book.columns[0]?.id ?? '', 'id'),
    ).rejects.toMatchObject({ code: 'PRIMARY_KEY_COLUMN', status: 409 });
    expect(await records.get('table_registry', bookId)).toBeDefined();
  });

  it('shows a change to another running instance', async () => {
    const other = createServices(context.knex, context.redis);
    await other.store.onModuleInit();
    try {
      await other.records.list('table_registry', {});

      await createTable('book');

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

  it('runs one schema change at a time, and registry and tables stay equal', async () => {
    const id = await createTable('book');

    const outcomes = await Promise.allSettled(
      ['a', 'b', 'c', 'd'].map((name) => createColumn(id, { name })),
    );

    const refused = outcomes.filter((result) => result.status === 'rejected');
    expect(refused.length).toBeLessThan(4);
    for (const { reason } of refused) {
      expect(reason).toMatchObject({ code: 'SCHEMA_CHANGE_IN_PROGRESS' });
    }
    const registered = (await context.store.load()).get('book')?.columns ?? [];
    expect(registered.map(({ name }) => name)).toEqual(
      await columnNames(context.knex, 'book'),
    );
  });
});
