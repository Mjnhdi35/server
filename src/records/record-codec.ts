import { z } from 'zod';
import type { LogicalColumnType } from '../registry/column-type.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';

export type RecordValue = string | number | boolean | null;
export type RecordRow = Record<string, RecordValue>;

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const UINT64_MAX = 18446744073709551615n;

const bigintInputSchema = z
  .string()
  .regex(/^\d{1,20}$/, { message: 'Send bigint values as decimal strings' })
  .refine((value) => BigInt(value) <= UINT64_MAX, {
    message: 'Value exceeds the unsigned 64-bit maximum',
  });

const VALUE_SCHEMAS: Record<LogicalColumnType, z.ZodType<RecordValue>> = {
  string: z.string(),
  text: z.string(),
  integer: z.number().int().min(INT32_MIN).max(INT32_MAX),
  bigint: bigintInputSchema,
  boolean: z.boolean(),
};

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
  const base = column.isRequired
    ? VALUE_SCHEMAS[column.type]
    : VALUE_SCHEMAS[column.type].nullable();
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

function readValue(column: PlannedColumn, raw: unknown): RecordValue {
  if (raw === null) {
    return null;
  }
  switch (column.type) {
    case 'string':
    case 'text':
      if (typeof raw === 'string') return raw;
      break;
    case 'integer':
      if (typeof raw === 'number') return raw;
      break;
    case 'bigint':
      if (typeof raw === 'string' || typeof raw === 'number')
        return String(raw);
      break;
    case 'boolean':
      if (raw === 0 || raw === 1) return raw === 1;
      if (typeof raw === 'boolean') return raw;
      break;
    default: {
      const unreachable: never = column.type;
      throw new Error(`Unknown logical column type: ${String(unreachable)}`);
    }
  }
  throw mismatch(column, raw);
}

function mismatch(column: PlannedColumn, raw: unknown): Error {
  return new Error(
    `Stored value of ${column.name} does not match ${column.type}: ${typeof raw}`,
  );
}

export function parseFilterValue(
  column: PlannedColumn,
  text: string,
): RecordValue | undefined {
  switch (column.type) {
    case 'string':
    case 'text':
      return text;
    case 'integer':
      return /^-?\d+$/.test(text) ? Number(text) : undefined;
    case 'bigint':
      return /^\d+$/.test(text) ? text : undefined;
    case 'boolean':
      if (text === 'true') return true;
      if (text === 'false') return false;
      return undefined;
    default: {
      const unreachable: never = column.type;
      throw new Error(`Unknown logical column type: ${String(unreachable)}`);
    }
  }
}
