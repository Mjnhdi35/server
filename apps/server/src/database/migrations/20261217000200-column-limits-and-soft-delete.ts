import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { databaseOf } from '../drop-tables.js';

// ADR-0011: column_registry stores the limits that the database sets on a column, a format and a
// label; table_registry stores a label and the column that marks a row as deleted.

const OLD_LOGICAL_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
  'uuid',
  'datetime',
];
const NEW_LOGICAL_TYPES = [...OLD_LOGICAL_TYPES, 'decimal', 'enum'];
const FORMATS = ['email'];

const idSchema = z.union([z.string(), z.int()]).transform(String);

export async function up(knex: Knex): Promise<void> {
  // Knex writes CHECK after AFTER, which MySQL rejects, so the new columns go last.
  await knex.schema.alterTable('column_registry', (table) => {
    table.integer('max_length').unsigned().nullable();
    table.tinyint('numeric_precision').unsigned().nullable();
    table.tinyint('numeric_scale').unsigned().nullable();
    table.text('enum_values').nullable();
    table
      .string('format', 16)
      .nullable()
      .checkIn(FORMATS, 'CK_column_registry_format');
    table.string('label', 255).nullable();
  });
  await setColumnTypes(knex, NEW_LOGICAL_TYPES);
  await knex.schema.alterTable('table_registry', (table) => {
    table.string('label', 255).nullable();
    table.bigInteger('soft_delete_column_id').unsigned().nullable();
  });
  await knex.schema.alterTable('table_registry', (table) => {
    table
      .foreign(
        ['id', 'soft_delete_column_id'],
        'FK_table_registry_soft_delete_column',
      )
      .references(['table_id', 'id'])
      .inTable('column_registry')
      .onDelete('RESTRICT');
  });
  await storeMaxLengths(knex);
  await setUsersEmailFormat(knex);
}

export async function down(knex: Knex): Promise<void> {
  const newTypes: unknown = await knex('column_registry')
    .whereIn('column_type', ['decimal', 'enum'])
    .first('id');
  if (newTypes !== undefined) {
    throw new Error(
      'Cannot revert ADR-0011: decimal or enum columns are registered; unregister them first',
    );
  }
  await knex.schema.alterTable('table_registry', (table) => {
    table.dropForeign(
      ['id', 'soft_delete_column_id'],
      'FK_table_registry_soft_delete_column',
    );
  });
  await knex.schema.alterTable('table_registry', (table) => {
    table.dropColumns('label', 'soft_delete_column_id');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropChecks('CK_column_registry_format');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropColumns(
      'max_length',
      'numeric_precision',
      'numeric_scale',
      'enum_values',
      'format',
      'label',
    );
  });
  await setColumnTypes(knex, OLD_LOGICAL_TYPES);
}

async function setColumnTypes(
  knex: Knex,
  types: readonly string[],
): Promise<void> {
  await knex.schema.alterTable('column_registry', (table) => {
    table.dropChecks('CK_column_registry_column_type');
  });
  await knex.schema.alterTable('column_registry', (table) => {
    table
      .string('column_type', 255)
      .nullable()
      .checkIn([...types], 'CK_column_registry_column_type')
      .alter();
  });
}

/**
 * The registry tables and information_schema use different collations, so the two are read apart
 * and matched here instead of joined.
 */
async function storeMaxLengths(knex: Knex): Promise<void> {
  const columns = z
    .array(z.object({ id: idSchema, table_name: z.string(), name: z.string() }))
    .parse(
      await knex('column_registry as c')
        .join('table_registry as t', 't.id', 'c.table_id')
        .where({ 'c.kind': 'column', 'c.column_type': 'string' })
        .select('c.id', 't.name as table_name', 'c.name'),
    );
  const lengths = z
    .array(
      z.object({
        table_name: z.string(),
        column_name: z.string(),
        max_length: z.coerce.number().int(),
      }),
    )
    .parse(
      await knex('information_schema.COLUMNS')
        .where('TABLE_SCHEMA', databaseOf(knex))
        .whereIn('DATA_TYPE', ['varchar', 'char'])
        .select(
          'TABLE_NAME as table_name',
          'COLUMN_NAME as column_name',
          'CHARACTER_MAXIMUM_LENGTH as max_length',
        ),
    );
  for (const column of columns) {
    const length = lengths.find(
      (candidate) =>
        candidate.table_name === column.table_name &&
        candidate.column_name === column.name,
    );
    if (length !== undefined) {
      await knex('column_registry')
        .where({ id: column.id })
        .update({ max_length: length.max_length });
    }
  }
}

/** On a new database the users columns are not registered yet; the bootstrap adds them. */
async function setUsersEmailFormat(knex: Knex): Promise<void> {
  const users: unknown = await knex('table_registry')
    .where({ name: 'users' })
    .first('id');
  if (users === undefined) {
    return;
  }
  await knex('column_registry')
    .where({
      table_id: z.object({ id: idSchema }).parse(users).id,
      name: 'email',
      kind: 'column',
    })
    .update({ format: 'email' });
}
