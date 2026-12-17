import {
  connectRegistry,
  createTableInDatabase,
  disconnect,
  idOf,
  resetRegistry,
  type RegistryTestContext,
} from '../registry/support/registry-database.js';

describe('column limits, checks against the database and soft delete (integration, ADR-0011)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
  });

  afterAll(async () => {
    await disconnect(context);
  });

  beforeEach(async () => {
    await resetRegistry(context);
    await createTableInDatabase(context.knex, 'products', (table) => {
      table.string('sku', 16).notNullable().unique();
      table.decimal('price', 12, 2).notNullable();
      table
        .enu('status', ['active', 'archived'])
        .notNullable()
        .defaultTo('active');
      table.integer('stock').notNullable().defaultTo(0);
      table.datetime('deleted_at', { precision: 6 });
    });
  });

  const register = (columns: Record<string, unknown>[], extra = {}) =>
    context.records.create('table_registry', {
      name: 'products',
      columns,
      ...extra,
    });

  const products = [
    {
      name: 'sku',
      column_type: 'string',
      is_required: true,
      unique_key: 'sku',
    },
    { name: 'price', column_type: 'decimal', is_required: true },
    { name: 'status', column_type: 'enum' },
    { name: 'stock', column_type: 'integer' },
    { name: 'deleted_at', column_type: 'datetime', is_readonly: true },
  ];

  it('refuses a type, an optional column and a unique key that the database does not have', async () => {
    await expect(
      register([{ name: 'stock', column_type: 'boolean' }]),
    ).rejects.toMatchObject({ code: 'COLUMN_TYPE_MISMATCH', status: 422 });
    await expect(
      register([{ name: 'price', column_type: 'decimal' }]),
    ).rejects.toMatchObject({ code: 'COLUMN_MUST_BE_REQUIRED', status: 422 });
    await expect(
      register([
        {
          name: 'price',
          column_type: 'decimal',
          is_required: true,
          unique_key: 'price',
        },
      ]),
    ).rejects.toMatchObject({
      code: 'UNIQUE_KEY_NOT_IN_DATABASE',
      status: 422,
    });
  });

  it('stores the limits it read and refuses values outside them with 422', async () => {
    await register(products);
    const { records } = context;

    const created = await records.create('products', {
      sku: 'A-1',
      price: '12.50',
    });
    expect(created).toMatchObject({
      price: '12.50',
      status: 'active',
      stock: 0,
    });

    for (const body of [
      { sku: 'S'.repeat(17), price: '1.00' },
      { sku: 'A-2', price: '1.239' },
      { sku: 'A-3', price: 'abc' },
      { sku: 'A-4', price: '1.00', status: 'banana' },
    ]) {
      await expect(records.create('products', body)).rejects.toMatchObject({
        code: 'INVALID_RECORD',
        status: 422,
      });
    }
    await expect(
      records.create('column_registry', {
        table_id: '1',
        name: 'x',
        column_type: 'string',
        max_length: 3,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RECORD' });
  });

  it('hides a soft-deleted record and keeps its row', async () => {
    await register(products, { soft_delete_column: 'deleted_at' });
    const { records, knex } = context;
    const id = idOf(
      await records.create('products', { sku: 'A-1', price: '1.00' }),
    );

    await records.remove('products', id);

    await expect(records.get('products', id)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
    });
    expect((await records.list('products', {})).items).toEqual([]);
    await expect(records.remove('products', id)).rejects.toMatchObject({
      code: 'RECORD_NOT_FOUND',
    });
    expect(
      await knex('products').whereNotNull('deleted_at').count('* as rows'),
    ).toEqual([{ rows: '1' }]);
  });

  it('refuses a soft-delete column that is not a read-only optional datetime, and unregistering it', async () => {
    await expect(
      register(products, { soft_delete_column: 'stock' }),
    ).rejects.toMatchObject({ code: 'SOFT_DELETE_COLUMN_INVALID' });

    const table = await register(products, {
      soft_delete_column: 'deleted_at',
    });
    const column = await context
      .knex('column_registry')
      .where({ table_id: idOf(table), name: 'deleted_at' })
      .first('id');
    await expect(
      context.records.remove('column_registry', String(column.id)),
    ).rejects.toMatchObject({ code: 'SOFT_DELETE_COLUMN', status: 409 });
  });

  it('marks a deleted user instead of removing the row, and stops listing them', async () => {
    const { records, knex } = context;
    const user = await records.create('users', {
      email: ' Ann@X.io ',
      password: 'secret-password',
    });

    await records.remove('users', idOf(user));

    const emails = (await records.list('users', { fields: 'email' })).items;
    expect(emails).not.toContainEqual({ email: 'ann@x.io' });
    expect(
      await knex('users')
        .where({ email: 'ann@x.io' })
        .whereNotNull('deleted_at')
        .count('* as rows'),
    ).toEqual([{ rows: '1' }]);
  });
});
