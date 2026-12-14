import { z } from 'zod';
import { COLUMN_TYPES, type ColumnValue } from '../registry/column-type.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';

export type RecordValue = ColumnValue | null;
export type RecordRow = Record<string, RecordValue>;

export function buildRecordSchema(
  table: RegisteredTable,
  mode: 'create' | 'update',
) {
  const writable = table.columns.filter((column) => !column.isAutoIncrement);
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
  table: RegisteredTable,
  raw: Record<string, unknown>,
): RecordRow {
  return Object.fromEntries(
    table.columns.map((column) => [
      column.name,
      readValue(column, raw[column.name]),
    ]),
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
