import {
  connectRegistry,
  createTableInDatabase,
  disconnect,
  idOf,
  resetRegistry,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

describe('records of a registered table (integration)', () => {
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
    await createTableInDatabase(context.knex, 'books', (table) => {
      table.string('title', 255).notNullable();
      table.integer('pages');
      table.bigInteger('owner_id').unsigned();
      table.boolean('published');
      table.string('isbn', 255).unique();
    });
    await records.create('table_registry', {
      name: 'books',
      columns: [
        { name: 'title', column_type: 'string', is_required: true },
        { name: 'pages', column_type: 'integer' },
        { name: 'owner_id', column_type: 'bigint' },
        { name: 'published', column_type: 'boolean' },
        { name: 'isbn', column_type: 'string', unique_key: 'isbn' },
      ],
    });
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
    const id = idOf(created);

    expect(await records.get('books', id)).toEqual(created);
    await expect(records.get('books', '999999')).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
      status: 404,
    });
  });

  it('rejects a record without a required field, or with an unknown field', async () => {
    await expect(records.create('books', { pages: 1 })).rejects.toMatchObject({
      code: 'INVALID_RECORD',
      status: 422,
    });
    await expect(
      records.create('books', { title: 'x', colour: 'red' }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD', status: 422 });
  });

  it('updates only the given fields and reads a null back', async () => {
    const created = await records.create('books', {
      title: 'Dune',
      pages: 412,
      published: true,
    });
    const id = idOf(created);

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
    const id = idOf(created);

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

  it('filters by several conditions, sorts, selects fields and skips records', async () => {
    for (const [title, pages] of [
      ['Dune', 412],
      ['Emma', 474],
      ['100% Dune', 90],
      ['Dune Messiah', 256],
    ]) {
      await records.create('books', { title, pages });
    }

    const page = await records.list('books', {
      filter: { title: { contains: 'Dune' }, pages: { gte: '100' } },
      sort: '-pages',
      fields: 'title',
    });
    const escaped = await records.list('books', {
      filter: { title: { contains: '0% D' } },
    });
    const second = await records.list('books', {
      sort: 'title',
      limit: '1',
      offset: '1',
    });

    expect(page.items).toEqual([{ title: 'Dune' }, { title: 'Dune Messiah' }]);
    expect(escaped.items).toHaveLength(1);
    expect(second.items).toMatchObject([{ title: 'Dune' }]);
  });

  it('replaces a reference with the fields of its record, and rejects one that does not exist', async () => {
    await createTableInDatabase(context.knex, 'reviews', (table) => {
      table
        .bigInteger('book_id')
        .unsigned()
        .references('id')
        .inTable('books')
        .onDelete('CASCADE');
    });
    await records.create('table_registry', {
      name: 'reviews',
      columns: [{ name: 'book_id', column_type: 'bigint' }],
    });
    const bookId = (await context.store.get())
      .get('reviews')
      ?.columns.find(({ name }) => name === 'book_id')?.id;
    await records.update('column_registry', bookId ?? 'missing', {
      references_table_id: (await context.store.get()).get('books')?.id,
    });
    const book = await records.create('books', { title: 'Dune' });
    const review = await records.create('reviews', { book_id: book.id });
    await records.create('reviews', { book_id: null });

    expect(
      await records.get('reviews', idOf(review), {
        fields: 'id,book_id.title',
      }),
    ).toEqual({ id: review.id, book_id: { title: 'Dune' } });
    expect(
      (await records.list('reviews', { fields: 'book_id.*' })).items,
    ).toMatchObject([{ book_id: { title: 'Dune' } }, { book_id: null }]);
    await expect(
      records.create('reviews', { book_id: '999' }),
    ).rejects.toMatchObject({ code: 'REFERENCE_NOT_FOUND', status: 422 });
  });

  it('rejects a bigint that is not a decimal string as an invalid record', async () => {
    await expect(
      records.create('books', { title: 'x', owner_id: '12a' }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD', status: 422 });
  });

  it('rejects a string longer than its column instead of failing in the database', async () => {
    await expect(
      records.create('books', { title: 'a'.repeat(256) }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD', status: 422 });
  });

  it('serves a table with a uuid key, hiding and protecting its flagged columns', async () => {
    await context.knex.schema.createTable('notes', (table) => {
      table.specificType('id', 'binary(16)').primary();
      table.string('body', 255).notNullable();
      table.string('secret', 255);
      table.datetime('written_at', { precision: 6 }).notNullable();
    });
    await records.create('table_registry', {
      name: 'notes',
      key_type: 'uuid',
      columns: [
        { name: 'body', column_type: 'string', is_required: true },
        { name: 'secret', column_type: 'string', is_hidden: true },
        { name: 'written_at', column_type: 'datetime', is_required: true },
      ],
    });

    await expect(
      records.create('notes', {
        body: 'a',
        secret: 'x',
        written_at: '2026-12-16T08:00:00Z',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD' });
    const first = await records.create('notes', {
      body: 'a',
      written_at: '2026-12-16T08:00:00+07:00',
    });
    const second = await records.create('notes', {
      body: 'b',
      written_at: '2026-12-16T09:00:00Z',
    });
    const id = idOf(first);
    await records.update('notes', id, { body: 'a2' });

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
    expect(await records.get('notes', id)).toEqual({
      id,
      body: 'a2',
      written_at: '2026-12-16T01:00:00.000Z',
    });
    const page = await records.list('notes', { limit: '1' });
    expect(page).toEqual({
      items: [expect.objectContaining({ id })],
      nextCursor: id,
    });
    expect(
      (await records.list('notes', { after: page.nextCursor ?? '' })).items,
    ).toEqual([expect.objectContaining({ id: second.id })]);
    await expect(records.get('notes', '12')).rejects.toMatchObject({
      code: 'INVALID_ID',
      status: 422,
    });
    await records.remove('notes', id);
    await expect(records.get('notes', id)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
    });
  });

  it('answers not found for a table that is not registered', async () => {
    await expect(records.list('missing', {})).rejects.toMatchObject({
      code: 'TABLE_NOT_FOUND',
      status: 404,
    });
  });
});
