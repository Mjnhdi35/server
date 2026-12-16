import { z } from 'zod';
import { COLUMN_TYPES, type ColumnValue } from '../registry/column-type.js';
import type {
  PlannedColumn,
  PlannedTable,
} from '../registry/table-definition.js';

export type RecordValue = ColumnValue | null;
/**
 * A nested record replaces the id in a column whose reference was requested. An alias holds the
 * records that point to this one, or their ids, or one record or null for a one-to-one relation.
 */
export interface RecordRow {
  [field: string]: RecordValue | RecordRow | (RecordRow | string)[];
}

export function buildRecordSchema(
  table: Pick<PlannedTable, 'columns'>,
  mode: 'create' | 'update',
) {
  const writable = table.columns.filter(
    (column) => !column.isPrimaryKey && !column.isHidden && !column.isReadonly,
  );
  const shape = Object.fromEntries(
    writable.map((column) => [column.name, fieldSchema(column, mode)]),
  );
  return z.strictObject(shape);
}

function fieldSchema(column: PlannedColumn, mode: 'create' | 'update') {
  const { input } = COLUMN_TYPES[column.type];
  const base = column.isRequired ? input : input.nullable();
  return mode === 'create' && column.isRequired ? base : base.optional();
}

export function readRecordRow(
  columns: readonly PlannedColumn[],
  raw: Record<string, unknown>,
): RecordRow {
  return Object.fromEntries(
    columns
      .filter((column) => !column.isHidden)
      .map((column) => [column.name, readValue(column, raw[column.name])]),
  );
}

function readValue(column: PlannedColumn, stored: unknown): RecordValue {
  if (stored === null) {
    return null;
  }
  const value = COLUMN_TYPES[column.type].read(stored);
  if (value === undefined) {
    throw new Error(
      `Stored value of ${column.name} does not match ${column.type}: ${typeof stored}`,
    );
  }
  return value;
}

export function parseFilterValue(
  column: PlannedColumn,
  text: string,
): RecordValue | undefined {
  const { input, fromText } = COLUMN_TYPES[column.type];
  const parsed = input.safeParse(fromText(text));
  return parsed.success ? parsed.data : undefined;
}
