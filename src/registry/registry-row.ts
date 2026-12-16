import { z } from 'zod';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import type {
  PlannedColumn,
  PlannedRelation,
  StoredColumn,
  StoredRelation,
  StoredTable,
} from './table-definition.js';

const flagFromDatabase = z
  .union([z.literal(0), z.literal(1)])
  .transform((value) => value === 1);

export const tableRowSchema = z
  .object({
    id: z.coerce.string(),
    name: z.string(),
    description: z.string().nullable(),
    is_system: flagFromDatabase,
    version: z.number().int(),
  })
  .transform((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isSystem: row.is_system,
    version: row.version,
  }));

export const columnRowSchema = z
  .object({
    id: z.coerce.string(),
    table_name: z.string(),
    name: z.string(),
    column_type: z.enum(LOGICAL_COLUMN_TYPES),
    is_required: flagFromDatabase,
    is_unique: flagFromDatabase,
    is_primary_key: flagFromDatabase,
    is_auto_increment: flagFromDatabase,
    is_hidden: flagFromDatabase,
    is_readonly: flagFromDatabase,
    position: z.number().int(),
  })
  .transform((row) => ({
    id: row.id,
    tableName: row.table_name,
    name: row.name,
    type: row.column_type,
    isRequired: row.is_required,
    isUnique: row.is_unique,
    isPrimaryKey: row.is_primary_key,
    isAutoIncrement: row.is_auto_increment,
    isHidden: row.is_hidden,
    isReadonly: row.is_readonly,
    position: row.position,
  }));

export const relationRowSchema = z
  .object({
    id: z.coerce.string(),
    many_table: z.string(),
    many_column: z.string(),
    one_table: z.string(),
    one_alias: z.string().nullable(),
  })
  .transform((row): StoredRelation => ({
    id: row.id,
    manyTable: row.many_table,
    manyColumn: row.many_column,
    oneTable: row.one_table,
    oneAlias: row.one_alias,
  }));

export type TableRow = z.output<typeof tableRowSchema>;
export type ColumnRow = z.output<typeof columnRowSchema>;

export function toStoredColumn(row: ColumnRow): StoredColumn {
  const { tableName: _, ...column } = row;
  return column;
}

export function toStoredTable(
  table: TableRow,
  columns: readonly ColumnRow[],
  relations: readonly StoredRelation[],
): StoredTable {
  return {
    ...table,
    columns: columns.map(toStoredColumn),
    relations: relations.filter(
      (relation) =>
        relation.manyTable === table.name || relation.oneTable === table.name,
    ),
  };
}

export function columnInsertRow(tableId: string, column: PlannedColumn) {
  return {
    table_id: tableId,
    name: column.name,
    column_type: column.type,
    is_required: column.isRequired,
    is_unique: column.isUnique,
    is_primary_key: column.isPrimaryKey,
    is_auto_increment: column.isAutoIncrement,
    is_hidden: column.isHidden,
    is_readonly: column.isReadonly,
    position: column.position,
  };
}

export function relationInsertRow(relation: PlannedRelation) {
  return {
    many_table: relation.manyTable,
    many_column: relation.manyColumn,
    one_table: relation.oneTable,
    one_alias: relation.oneAlias,
  };
}
