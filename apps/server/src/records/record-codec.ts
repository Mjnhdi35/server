import { z } from '@monorepo/validation';
import { COLUMN_TYPES, type ColumnValue } from '../registry/column-type.js';
import type {
  ColumnLimits,
  PlannedColumn,
  PlannedTable,
} from '../registry/table-definition.js';
import { emailSchema } from '../common/schemas/email.schema.js';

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

/** The values a column accepts: its type, its format, and the limits the database sets on it. */
export function columnInput(column: PlannedColumn): z.ZodType<ColumnValue> {
  if (column.format === 'email') {
    return emailSchema;
  }
  return COLUMN_TYPES[column.type].input.superRefine((value, context) => {
    const problem = limitProblem(value, column.limits);
    if (problem !== null) {
      context.addIssue({ code: 'custom', message: problem });
    }
  });
}

function limitProblem(value: ColumnValue, limits: ColumnLimits): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const { maxLength, precision, scale, enumValues } = limits;
  if (enumValues !== null && !enumValues.includes(value)) {
    return `Use one of: ${enumValues.join(', ')}`;
  }
  // MySQL counts characters, not UTF-16 code units.
  if (maxLength !== null && Array.from(value).length > maxLength) {
    return `Use at most ${maxLength} characters`;
  }
  if (precision !== null && scale !== null) {
    const [whole = '', fraction = ''] = value.replace(/^-/, '').split('.');
    if (fraction.length > scale) {
      return `Use at most ${scale} decimal places`;
    }
    if (whole.replace(/^0+(?=\d)/, '').length > precision - scale) {
      return `Use at most ${precision - scale} digits before the decimal point`;
    }
  }
  return null;
}

function fieldSchema(column: PlannedColumn, mode: 'create' | 'update') {
  const input = columnInput(column);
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
  const parsed = columnInput(column).safeParse(
    COLUMN_TYPES[column.type].fromText(text),
  );
  return parsed.success ? parsed.data : undefined;
}
