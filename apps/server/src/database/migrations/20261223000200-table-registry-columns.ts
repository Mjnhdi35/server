import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import {
  createdAtColumn,
  renameColumn,
  updatedAtColumn,
} from '../schema-columns.js';

// ADR-0014: table_registry describes a table completely. The primary key is always the column
// named `id`, so the pointer to it goes; `label` becomes `display_name`.

/** Registry rows that the bootstrap adds for the new columns. */
const ADDED_COLUMNS = [
  'is_singleton',
  'is_hidden',
  'sort',
  'created_at',
  'updated_at',
  'created_by',
];

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('table_registry', (table) => {
    table.dropForeign(
      ['id', 'primary_column_id'],
      'FK_table_registry_primary_column',
    );
  });
  await knex.schema.alterTable('table_registry', (table) => {
    table.dropIndex([], 'FK_table_registry_primary_column');
    table.dropColumn('primary_column_id');
  });
  await renameColumn(knex, 'table_registry', 'label', 'display_name');
  await knex.schema.alterTable('table_registry', (table) => {
    table.boolean('is_singleton').notNullable().defaultTo(false);
    table.boolean('is_hidden').notNullable().defaultTo(false);
    table.integer('sort').nullable();
    createdAtColumn(knex, table, 'created_at');
    updatedAtColumn(knex, table, 'updated_at');
    table.specificType('created_by', 'binary(16)').nullable();
    table
      .foreign('created_by', 'FK_table_registry_created_by')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL');
  });

  const registry = await registryId(knex);
  if (registry !== undefined) {
    await knex('column_registry')
      .where({ table_id: registry, name: 'primary_column_id' })
      .delete();
    await knex('column_registry')
      .where({ table_id: registry, name: 'label' })
      .update({ name: 'display_name' });
  }
}

export async function down(knex: Knex): Promise<void> {
  const registry = await registryId(knex);
  if (registry !== undefined) {
    await knex('column_registry')
      .where({ table_id: registry })
      .whereIn('name', ADDED_COLUMNS)
      .delete();
    await knex('column_registry')
      .where({ table_id: registry, name: 'display_name' })
      .update({ name: 'label' });
  }
  // MySQL commits each DDL statement, so a revert that stopped halfway runs again from here.
  if (await knex.schema.hasColumn('table_registry', 'created_by')) {
    await knex.schema.alterTable('table_registry', (table) => {
      table.dropForeign('created_by', 'FK_table_registry_created_by');
    });
    await knex.schema.alterTable('table_registry', (table) => {
      table.dropColumns(...ADDED_COLUMNS);
    });
    await renameColumn(knex, 'table_registry', 'display_name', 'label');
  }
  if (!(await knex.schema.hasColumn('table_registry', 'primary_column_id'))) {
    await restorePrimaryColumn(knex);
  }
  if (registry !== undefined) {
    await registerPrimaryColumn(knex, registry);
  }
}

async function restorePrimaryColumn(knex: Knex): Promise<void> {
  await knex.schema.alterTable('table_registry', (table) => {
    table.bigInteger('primary_column_id').unsigned().nullable();
  });
  const keys = z
    .array(z.object({ id: idSchema, table_id: idSchema }))
    .parse(
      await knex('column_registry')
        .where({ name: 'id', kind: 'column' })
        .select('id', 'table_id'),
    );
  for (const key of keys) {
    await knex('table_registry')
      .where({ id: key.table_id })
      .update({ primary_column_id: key.id });
  }
  await knex.schema.alterTable('table_registry', (table) => {
    table
      .foreign(['id', 'primary_column_id'], 'FK_table_registry_primary_column')
      .references(['table_id', 'id'])
      .inTable('column_registry')
      .onDelete('RESTRICT');
  });
}

async function registerPrimaryColumn(
  knex: Knex,
  registry: string,
): Promise<void> {
  const existing: unknown = await knex('column_registry')
    .where({ table_id: registry, name: 'primary_column_id' })
    .first('id');
  if (existing !== undefined) {
    return;
  }
  const row: unknown = await knex('column_registry')
    .where({ table_id: registry })
    .max('position as position')
    .first();
  const { position } = z.object({ position: z.number().int() }).parse(row);
  await knex('column_registry').insert({
    table_id: registry,
    name: 'primary_column_id',
    kind: 'column',
    column_type: 'bigint',
    is_required: false,
    is_auto_increment: false,
    is_hidden: false,
    is_readonly: false,
    position: position + 1,
  });
}

const idSchema = z.union([z.string(), z.int()]).transform(String);

async function registryId(knex: Knex): Promise<string | undefined> {
  const row: unknown = await knex('table_registry')
    .where({ name: 'table_registry' })
    .first('id');
  return z.object({ id: idSchema }).optional().parse(row)?.id;
}
