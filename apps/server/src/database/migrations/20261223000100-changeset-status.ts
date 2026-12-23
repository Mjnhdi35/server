import type { Knex } from 'knex';
import { z } from '@monorepo/validation';

// ADR-0012 point 4: a changeset is logged as pending before the DDL runs, then applied or failed.

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('changeset_log', (table) => {
    table
      .string('status', 16)
      .notNullable()
      .defaultTo('applied')
      .checkIn(['pending', 'applied', 'failed'], 'CK_changeset_log_status');
  });
  await registerStatusColumn(knex);
}

export async function down(knex: Knex): Promise<void> {
  const log = await changesetLogId(knex);
  if (log !== undefined) {
    await knex('column_registry')
      .where({ table_id: log, name: 'status' })
      .delete();
  }
  await knex.schema.alterTable('changeset_log', (table) => {
    table.dropChecks('CK_changeset_log_status');
  });
  await knex.schema.alterTable('changeset_log', (table) => {
    table.dropColumn('status');
  });
}

/** On a new database changeset_log is not registered yet; the bootstrap adds the column. */
async function registerStatusColumn(knex: Knex): Promise<void> {
  const log = await changesetLogId(knex);
  if (log === undefined) {
    return;
  }
  const row: unknown = await knex('column_registry')
    .where({ table_id: log })
    .max('position as position')
    .first();
  const { position } = z.object({ position: z.number().int() }).parse(row);
  await knex('column_registry').insert({
    table_id: log,
    name: 'status',
    kind: 'column',
    column_type: 'string',
    is_required: false,
    is_auto_increment: false,
    is_hidden: false,
    is_readonly: false,
    position: position + 1,
    max_length: 16,
  });
}

async function changesetLogId(knex: Knex): Promise<string | undefined> {
  const row: unknown = await knex('table_registry')
    .where({ name: 'changeset_log' })
    .first('id');
  return z
    .object({ id: z.union([z.string(), z.int()]).transform(String) })
    .optional()
    .parse(row)?.id;
}
