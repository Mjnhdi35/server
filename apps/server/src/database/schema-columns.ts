import type { Knex } from 'knex';

/**
 * Column helpers for the application tables. Knex's builder covers every column except two: a
 * fixed-length binary(16) (Knex writes varbinary) and a timestamp that MySQL refreshes on update
 * (Knex has no ON UPDATE for columns). Renaming a column is the third gap; see renameColumn.
 */
export function uuidColumn(
  table: Knex.CreateTableBuilder,
  name: string,
): Knex.ColumnBuilder {
  return table.specificType(name, 'binary(16)').notNullable();
}

export function createdAtColumn(
  knex: Knex,
  table: Knex.CreateTableBuilder,
  name = 'createdAt',
): void {
  table
    .datetime(name, { precision: 6 })
    .notNullable()
    .defaultTo(knex.fn.now(6));
}

export function updatedAtColumn(
  knex: Knex,
  table: Knex.CreateTableBuilder,
  name = 'updatedAt',
): void {
  table
    .datetime(name, { precision: 6 })
    .notNullable()
    .defaultTo(knex.raw('CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'));
}

/**
 * Renames a column and keeps its definition. Knex's MySQL `renameColumn` rewrites the column with
 * `CHANGE` from `SHOW FIELDS`, and quotes a `CURRENT_TIMESTAMP(6)` default as text, which MySQL
 * rejects. MySQL 8 renames in place with `RENAME COLUMN`, which the builder cannot express.
 */
export async function renameColumn(
  knex: Knex,
  tableName: string,
  from: string,
  to: string,
): Promise<void> {
  await knex.raw('alter table ?? rename column ?? to ??', [
    tableName,
    from,
    to,
  ]);
}

/** The binary(16) form of a UUID, as the application tables store it. */
export function uuidToBinary(uuid: string): Buffer {
  return Buffer.from(uuid.replaceAll('-', ''), 'hex');
}
