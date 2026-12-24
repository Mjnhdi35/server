import type { Knex } from 'knex';

/**
 * Column helpers for the application tables. Knex's builder covers every column except two: a
 * fixed-length binary(16) (Knex writes varbinary) and a timestamp that MySQL refreshes on update
 * (Knex has no ON UPDATE for columns).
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

/** The binary(16) form of a UUID, as the application tables store it. */
export function uuidToBinary(uuid: string): Buffer {
  return Buffer.from(uuid.replaceAll('-', ''), 'hex');
}
