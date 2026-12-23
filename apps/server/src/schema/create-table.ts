import type { Knex } from 'knex';
import { VARCHAR_MAX_LENGTH } from '../database/column-limits.js';
import { uuidColumn } from '../database/schema-columns.js';
import { DEFAULT_PRECISION, DEFAULT_SCALE } from './column-defaults.js';
import type { CreateTableInput, NewColumnInput } from './schema.input.js';

/** Creates the physical table of a user table. */
export async function createUserTable(
  knex: Knex,
  input: CreateTableInput,
): Promise<void> {
  await knex.schema.createTable(input.name, (table) => {
    defineUserTable(table, input);
  });
}

/** The `id` key, the columns and the unique sets of a user table. */
export function defineUserTable(
  table: Knex.CreateTableBuilder,
  input: CreateTableInput,
): void {
  if (input.key_type === 'uuid') {
    uuidColumn(table, 'id').primary();
  } else {
    table.bigIncrements('id', { primaryKey: true });
  }
  for (const column of input.columns) {
    const builder = addColumn(table, column);
    if (column.isRequired) {
      builder.notNullable();
    } else {
      builder.nullable();
    }
  }
  for (const [index, columns] of uniqueSets(input.columns).entries()) {
    table.unique(columns, { indexName: `unique_${index + 1}` });
  }
}

function addColumn(
  table: Knex.CreateTableBuilder,
  column: NewColumnInput,
): Knex.ColumnBuilder {
  switch (column.type) {
    case 'string':
      return table.string(column.name, column.maxLength ?? VARCHAR_MAX_LENGTH);
    case 'text':
      return table.text(column.name);
    case 'integer':
      return table.integer(column.name);
    case 'bigint':
      // Unsigned like a bigint key, so a foreign key can reference it.
      return table.bigInteger(column.name).unsigned();
    case 'boolean':
      return table.boolean(column.name);
    case 'uuid':
      return table.specificType(column.name, 'binary(16)');
    case 'datetime':
      return table.datetime(column.name, { precision: 6 });
    case 'decimal': {
      const precision = column.precision ?? DEFAULT_PRECISION;
      return table.decimal(
        column.name,
        precision,
        column.scale ?? Math.min(DEFAULT_SCALE, precision),
      );
    }
    case 'enum':
      return table.enu(column.name, [...(column.enumValues ?? [])]);
  }
}

function uniqueSets(columns: readonly NewColumnInput[]): string[][] {
  const sets = new Map<string, string[]>();
  for (const column of columns) {
    if (column.uniqueKey !== null) {
      sets.set(column.uniqueKey, [
        ...(sets.get(column.uniqueKey) ?? []),
        column.name,
      ]);
    }
  }
  return [...sets.values()];
}
