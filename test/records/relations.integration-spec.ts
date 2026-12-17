import {
  connectRegistry,
  createTableInDatabase,
  disconnect,
  idOf,
  resetRegistry,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

describe('relations between registered tables (integration)', () => {
  let context: RegistryTestContext;
  let records: RegistryTestContext['records'];

  beforeAll(async () => {
    context = await connectRegistry();
    records = context.records;
  });

  afterAll(async () => {
    await disconnect(context);
  });

  /** Describes a foreign key on its column_registry row, and its alias in a row of its own. */
  const relate = async (
    manyTable: string,
    manyColumn: string,
    oneTable: string,
    oneAlias: string | null,
  ): Promise<string> => {
    const schema = await context.store.get();
    const columnId =
      schema.get(manyTable)?.columns.find(({ name }) => name === manyColumn)
        ?.id ?? 'missing';
    const oneTableId = schema.get(oneTable)?.id ?? 'missing';
    await records.update('column_registry', columnId, {
      references_table_id: oneTableId,
    });
    if (oneAlias !== null) {
      await records.create('column_registry', {
        table_id: oneTableId,
        name: oneAlias,
        kind: 'alias',
        inverse_of_column_id: columnId,
      });
    }
    return columnId;
  };

  beforeEach(async () => {
    await resetRegistry(context);
    const { knex } = context;
    await createTableInDatabase(knex, 'authors', (table) => {
      table.string('name', 255).notNullable();
    });
    await createTableInDatabase(knex, 'books', (table) => {
      table.string('title', 255).notNullable();
      table
        .bigInteger('author_id')
        .unsigned()
        .references('id')
        .inTable('authors');
    });
    await createTableInDatabase(knex, 'biographies', (table) => {
      table
        .bigInteger('author_id')
        .unsigned()
        .unique()
        .references('id')
        .inTable('authors')
        .onDelete('CASCADE');
      table.text('body');
    });
    await createTableInDatabase(knex, 'tags', (table) => {
      table.string('name', 255).notNullable();
    });
    await createTableInDatabase(knex, 'book_tags', (table) => {
      table
        .bigInteger('book_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('books')
        .onDelete('CASCADE');
      table
        .bigInteger('tag_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('tags')
        .onDelete('CASCADE');
      table.integer('position');
    });
    const register = (name: string, columns: Record<string, unknown>[]) =>
      records.create('table_registry', { name, columns });
    await register('authors', [
      { name: 'name', column_type: 'string', is_required: true },
    ]);
    await register('books', [
      { name: 'title', column_type: 'string', is_required: true },
      { name: 'author_id', column_type: 'bigint' },
    ]);
    await register('biographies', [
      { name: 'author_id', column_type: 'bigint', unique_key: 'author_id' },
      { name: 'body', column_type: 'text' },
    ]);
    await register('tags', [
      { name: 'name', column_type: 'string', is_required: true },
    ]);
    await register('book_tags', [
      { name: 'book_id', column_type: 'bigint', is_required: true },
      { name: 'tag_id', column_type: 'bigint', is_required: true },
      { name: 'position', column_type: 'integer' },
    ]);
    await relate('books', 'author_id', 'authors', 'books');
    await relate('biographies', 'author_id', 'authors', 'biography');
    await relate('book_tags', 'book_id', 'books', 'book_tags');
    await relate('book_tags', 'tag_id', 'tags', 'book_tags');
  });

  const seedLibrary = async () => {
    const herbert = idOf(await records.create('authors', { name: 'Herbert' }));
    const leguin = idOf(await records.create('authors', { name: 'Le Guin' }));
    const dune = idOf(
      await records.create('books', { title: 'Dune', author_id: herbert }),
    );
    const messiah = idOf(
      await records.create('books', { title: 'Messiah', author_id: herbert }),
    );
    await records.create('biographies', {
      author_id: herbert,
      body: 'Born 1920',
    });
    const classic = idOf(await records.create('tags', { name: 'classic' }));
    await records.create('book_tags', {
      book_id: dune,
      tag_id: classic,
      position: 1,
    });
    return { herbert, leguin, dune, messiah, classic };
  };

  it('lists the records that point to each record through an alias, and an empty list for none', async () => {
    await seedLibrary();

    expect(
      (await records.list('authors', { fields: 'name,books.title' })).items,
    ).toEqual([
      { name: 'Herbert', books: [{ title: 'Dune' }, { title: 'Messiah' }] },
      { name: 'Le Guin', books: [] },
    ]);
  });

  it('returns only the ids for an alias without sub-fields, and leaves aliases out of *', async () => {
    const { herbert, dune, messiah } = await seedLibrary();

    expect(
      await records.get('authors', herbert, { fields: 'name,books' }),
    ).toEqual({
      name: 'Herbert',
      books: [dune, messiah],
    });
    expect(await records.get('authors', herbert)).toEqual({
      id: herbert,
      name: 'Herbert',
    });
  });

  it('returns one record or null for an alias whose foreign key is unique', async () => {
    await seedLibrary();

    expect(
      (await records.list('authors', { fields: 'name,biography.body' })).items,
    ).toEqual([
      { name: 'Herbert', biography: { body: 'Born 1920' } },
      { name: 'Le Guin', biography: null },
    ]);
  });

  it('reads a many-to-many relation through the rows of its junction table', async () => {
    const { dune } = await seedLibrary();

    expect(
      await records.get('books', dune, {
        fields: 'title,book_tags.position,book_tags.tag_id.name',
      }),
    ).toEqual({
      title: 'Dune',
      book_tags: [{ position: 1, tag_id: { name: 'classic' } }],
    });
  });

  it('follows three relations and refuses a fourth', async () => {
    const { classic } = await seedLibrary();

    expect(
      await records.get('tags', classic, {
        fields: 'book_tags.book_id.author_id.name',
      }),
    ).toEqual({
      book_tags: [{ book_id: { author_id: { name: 'Herbert' } } }],
    });
    await expect(
      records.get('tags', classic, {
        fields: 'book_tags.book_id.author_id.books.title',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_QUERY', status: 422 });
  });

  it('returns at most 100 related records per parent', async () => {
    const author = idOf(await records.create('authors', { name: 'Prolific' }));
    await context.knex('books').insert(
      Array.from({ length: 101 }, (_, index) => ({
        title: `Book ${index}`,
        author_id: author,
      })),
    );

    const read = await records.get('authors', author, { fields: 'books' });

    expect(read['books']).toHaveLength(100);
  });

  it('answers RECORD_REFERENCED when a foreign key without cascade still points to the record', async () => {
    const { herbert } = await seedLibrary();

    await expect(records.remove('authors', herbert)).rejects.toMatchObject({
      code: 'RECORD_REFERENCED',
      status: 409,
    });
  });

  it('refuses a relation that the database has no foreign key for', async () => {
    await createTableInDatabase(context.knex, 'notes', (table) => {
      table.bigInteger('book_id').unsigned();
    });
    await records.create('table_registry', {
      name: 'notes',
      columns: [{ name: 'book_id', column_type: 'bigint' }],
    });

    await expect(
      relate('notes', 'book_id', 'books', null),
    ).rejects.toMatchObject({ code: 'RELATION_NOT_IN_DATABASE', status: 422 });
  });

  it('refuses a relation that starts at a system table', async () => {
    await expect(
      relate('user_roles', 'user_id', 'users', 'roles_held'),
    ).rejects.toMatchObject({ code: 'SYSTEM_TABLE', status: 403 });
  });

  it('renames an alias in place, and follows a table that a migration renamed', async () => {
    const { herbert } = await seedLibrary();
    const relation = (await context.store.get())
      .get('books')
      ?.relations.find(({ manyColumn }) => manyColumn === 'author_id');
    if (relation === undefined) {
      throw new Error('the relation is missing');
    }

    await records.update('column_registry', relation.aliasId ?? 'missing', {
      name: 'works',
    });
    await context.knex.schema.renameTable('books', 'novels');
    const novelsId = (await context.store.get()).get('books')?.id ?? '';
    await records.update('table_registry', novelsId, { name: 'novels' });

    expect(
      await records.get('authors', herbert, { fields: 'works.title' }),
    ).toEqual({ works: [{ title: 'Dune' }, { title: 'Messiah' }] });
    expect(
      await records.get('column_registry', relation.aliasId ?? 'missing'),
    ).toMatchObject({
      name: 'works',
      kind: 'alias',
      inverse_of_column_id: relation.id,
    });
  });

  it('reads the relations of the system tables that the bootstrap registers', async () => {
    const roles = (
      await records.list('roles', {
        fields: 'name,permissions.table_id.name,permissions.action',
      })
    ).items;

    expect(roles).toContainEqual({
      name: 'member',
      permissions: [{ table_id: { name: 'users' }, action: 'read' }],
    });
  });
});
