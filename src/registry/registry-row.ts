import { z } from 'zod';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import type { PlannedColumn, StoredTable } from './table-definition.js';

const flagFromDatabase = z
  .union([z.literal(0), z.literal(1)])
  .transform((value) => value === 1);

export const tableRowSchema = z
  .object({
    id: z.union([z.string(), z.number().int()]).transform(String),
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
    table_name: z.string(),
    name: z.string(),
    column_type: z.enum(LOGICAL_COLUMN_TYPES),
    is_required: flagFromDatabase,
    is_unique: flagFromDatabase,
    is_primary_key: flagFromDatabase,
    is_auto_increment: flagFromDatabase,
    reference_table: z.string().nullable(),
    reference_column: z.string().nullable(),
    position: z.number().int(),
  })
  .refine(
    (row) => (row.reference_table === null) === (row.reference_column === null),
    { message: 'reference_table and reference_column must be set together' },
  )
  .transform((row) => ({
    tableName: row.table_name,
    name: row.name,
    type: row.column_type,
    isRequired: row.is_required,
    isUnique: row.is_unique,
    isPrimaryKey: row.is_primary_key,
    isAutoIncrement: row.is_auto_increment,
    referenceTable: row.reference_table,
    referenceColumn: row.reference_column,
    position: row.position,
  }));

export type TableRow = z.output<typeof tableRowSchema>;
export type ColumnRow = z.output<typeof columnRowSchema>;

export function flagToDatabase(value: boolean): 0 | 1 {
  return value ? 1 : 0;
}

export function toPlannedColumn(row: ColumnRow): PlannedColumn {
  const column: PlannedColumn = {
    name: row.name,
    type: row.type,
    isRequired: row.isRequired,
    isUnique: row.isUnique,
    isPrimaryKey: row.isPrimaryKey,
    isAutoIncrement: row.isAutoIncrement,
    position: row.position,
  };
  if (row.referenceTable === null || row.referenceColumn === null) {
    return column;
  }
  return {
    ...column,
    references: {
      table: row.referenceTable,
      column: row.referenceColumn,
      onDelete: 'cascade',
    },
  };
}

export function toRegisteredTable(
  table: TableRow,
  columns: readonly ColumnRow[],
): StoredTable {
  return {
    id: table.id,
    name: table.name,
    description: table.description,
    isSystem: table.isSystem,
    version: table.version,
    columns: columns.map(toPlannedColumn),
  };
}

export function tableInsertValues(table: {
  readonly name: string;
  readonly description: string | null;
  readonly isSystem: boolean;
  readonly version: number;
}): (string | number | null)[] {
  return [
    table.name,
    table.description,
    flagToDatabase(table.isSystem),
    table.version,
  ];
}

export function columnInsertValues(
  tableName: string,
  column: PlannedColumn,
): (string | number | null)[] {
  return [
    tableName,
    column.name,
    column.type,
    flagToDatabase(column.isRequired),
    flagToDatabase(column.isUnique),
    flagToDatabase(column.isPrimaryKey),
    flagToDatabase(column.isAutoIncrement),
    column.references?.table ?? null,
    column.references?.column ?? null,
    column.position,
  ];
}
