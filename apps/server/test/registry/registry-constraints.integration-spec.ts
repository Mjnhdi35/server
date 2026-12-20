import { z } from '@monorepo/validation';
import {
  connectRegistry,
  disconnect,
  resetRegistry,
  type RegistryTestContext,
} from './support/registry-database.js';

const idSchema = z.object({ id: z.coerce.string() });

describe('rules the database enforces on the registry rows (integration, ADR-0010)', () => {
  let context: RegistryTestContext;

  beforeAll(async () => {
    context = await connectRegistry();
    await resetRegistry(context);
  });

  afterAll(async () => {
    await disconnect(context);
  });

  const tableId = async (name: string): Promise<string> =>
    idSchema.parse(
      await context.knex('table_registry').where({ name }).first('id'),
    ).id;

  const columnId = async (table: string, name: string): Promise<string> =>
    idSchema.parse(
      await context
        .knex('column_registry')
        .where({ table_id: await tableId(table), name })
        .first('id'),
    ).id;

  const alias = async (table: string, name: string, inverseOf: string) => ({
    table_id: await tableId(table),
    name,
    kind: 'alias',
    is_required: false,
    is_auto_increment: false,
    is_hidden: false,
    is_readonly: false,
    inverse_of_column_id: inverseOf,
    position: 900,
  });

  it('refuses a primary key column that belongs to another table', async () => {
    await expect(
      context
        .knex('table_registry')
        .where({ id: await tableId('roles') })
        .update({ primary_column_id: await columnId('users', 'id') }),
    ).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
  });

  it('refuses an alias with the name of a column of its table', async () => {
    const references = await columnId('column_registry', 'references_table_id');

    await expect(
      context
        .knex('column_registry')
        .insert(await alias('table_registry', 'name', references)),
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  it('refuses an alias on a table that the relation does not point to', async () => {
    const references = await columnId('column_registry', 'references_table_id');

    await expect(
      context
        .knex('column_registry')
        .insert(await alias('users', 'tables', references)),
    ).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
  });

  it('refuses to unregister a table that another table references', async () => {
    await expect(
      context
        .knex('table_registry')
        .where({ id: await tableId('roles') })
        .delete(),
    ).rejects.toMatchObject({ code: 'ER_ROW_IS_REFERENCED_2' });
  });

  it('refuses a permission on a table that is not registered', async () => {
    const role: unknown = await context
      .knex('roles')
      .where({ name: 'member' })
      .first('id');

    await expect(
      context.knex('table_permissions').insert({
        role_id: z.object({ id: z.instanceof(Buffer) }).parse(role).id,
        table_id: '999999',
        action: 'read',
      }),
    ).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
  });

  it('refuses a field kind outside column and alias', async () => {
    await expect(
      context
        .knex('column_registry')
        .where({ id: await columnId('users', 'email') })
        .update({ kind: 'formula' }),
    ).rejects.toMatchObject({ code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
  });
});
