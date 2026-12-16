import { z } from 'zod';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import type {
  PlannedColumn,
  StoredColumn,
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
    reference_table: z.string().nullable(),
    reference_column: z.string().nullable(),
    position: z.number().int(),
  })
  .refine(
    (row) => (row.reference_table === null) === (row.reference_column === null),
    { message: 'reference_table and reference_column must be set together' },
  )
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
    referenceTable: row.reference_table,
    referenceColumn: row.reference_column,
    position: row.position,
  }));

export type TableRow = z.output<typeof tableRowSchema>;
export type ColumnRow = z.output<typeof columnRowSchema>;

export function toStoredColumn(row: ColumnRow): StoredColumn {
  const { tableName: _, referenceTable, referenceColumn, ...column } = row;
  if (referenceTable === null || referenceColumn === null) {
    return column;
  }
  return {
    ...column,
    references: {
      table: referenceTable,
      column: referenceColumn,
      onDelete: 'cascade',
    },
  };
}

export function toStoredTable(
  table: TableRow,
  columns: readonly ColumnRow[],
): StoredTable {
  return { ...table, columns: columns.map(toStoredColumn) };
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
    reference_table: column.references?.table ?? null,
    reference_column: column.references?.column ?? null,
    position: column.position,
  };
}
