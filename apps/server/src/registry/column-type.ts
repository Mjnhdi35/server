import { z } from '@monorepo/validation';
import { VARCHAR_MAX_LENGTH } from '../database/column-limits.js';

export const LOGICAL_COLUMN_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
  'uuid',
  'datetime',
  'decimal',
  'enum',
] as const;

export type LogicalColumnType = (typeof LOGICAL_COLUMN_TYPES)[number];

export type ColumnValue = string | number | boolean;

/** What the driver receives for a column value. */
export type StoredValue = ColumnValue | Buffer | Date;

const UINT64_MAX = 18446744073709551615n;

export const bigintInputSchema = z
  .union([z.int().nonnegative().transform(String), z.string()])
  .pipe(
    z
      .string()
      // Without abort, refine also runs on text that BigInt cannot parse, and throws.
      .regex(/^\d{1,20}$/, {
        message: 'Send a positive integer, as a decimal string above 2^53',
        abort: true,
      })
      .refine((value) => BigInt(value) <= UINT64_MAX, {
        message: 'Value exceeds the unsigned 64-bit maximum',
      }),
  );

export type ColumnTypeDefinition = {
  /** Checks a value sent by a client. */
  readonly input: z.ZodType<ColumnValue>;
  /** Converts a checked value to what the driver stores. */
  readonly write: (value: ColumnValue) => StoredValue;
  /** Converts a value returned by the driver, or returns undefined when it does not fit. */
  readonly read: (stored: unknown) => ColumnValue | undefined;
  /** Converts text from a query string. The result must still pass `input`. */
  readonly fromText: (text: string) => unknown;
  readonly canBeKey: boolean;
  readonly canAutoIncrement: boolean;
};

/**
 * The only place that defines what a column type is. Validation, reading and filtering all use it,
 * so a new type is one new entry. The physical column is created by a migration.
 */
export const COLUMN_TYPES: Readonly<
  Record<LogicalColumnType, ColumnTypeDefinition>
> = {
  string: {
    input: z.string().max(VARCHAR_MAX_LENGTH),
    write: same,
    read: readString,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
  integer: {
    input: z.int32(),
    write: same,
    read: (stored) => (typeof stored === 'number' ? stored : undefined),
    fromText: (text) => (/^-?\d+$/.test(text) ? Number(text) : undefined),
    canBeKey: true,
    canAutoIncrement: true,
  },
  bigint: {
    // A JSON number loses precision above 2^53, so larger ids must be sent, and all are returned,
    // as decimal strings.
    input: bigintInputSchema,
    write: same,
    read: (stored) =>
      typeof stored === 'string' || typeof stored === 'number'
        ? String(stored)
        : undefined,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: true,
  },
  boolean: {
    input: z.boolean(),
    write: same,
    read: (stored) => (stored === 0 || stored === 1 ? stored === 1 : undefined),
    fromText: (text) =>
      text === 'true' || text === 'false' ? text === 'true' : undefined,
    canBeKey: true,
    canAutoIncrement: false,
  },
  text: {
    input: z.string(),
    write: same,
    read: readString,
    fromText: (text) => text,
    canBeKey: false,
    canAutoIncrement: false,
  },
  uuid: {
    // MySQL stores a UUID in binary(16); clients see the canonical text form.
    input: z.uuid(),
    write: (value) => Buffer.from(String(value).replaceAll('-', ''), 'hex'),
    read: (stored) =>
      Buffer.isBuffer(stored) && stored.length === 16
        ? uuidText(stored)
        : undefined,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
  datetime: {
    // Stored as datetime(6) in UTC; the connection uses the UTC time zone.
    input: z.iso.datetime({ offset: true }),
    write: (value) => new Date(String(value)),
    read: (stored) =>
      stored instanceof Date && !Number.isNaN(stored.getTime())
        ? stored.toISOString()
        : undefined,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
  decimal: {
    // A JSON number cannot hold every decimal exactly, so values travel as decimal strings. The
    // driver returns decimal columns as strings too.
    input: z.union([z.number().transform(String), z.string()]).pipe(
      z.string().regex(/^-?\d+(\.\d+)?$/, {
        message: 'Send a decimal number, such as "12.50"',
      }),
    ),
    write: same,
    read: (stored) =>
      typeof stored === 'string' || typeof stored === 'number'
        ? String(stored)
        : undefined,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
  enum: {
    // The allowed values are the column's own (`ColumnLimits.enumValues`).
    input: z.string(),
    write: same,
    read: readString,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
};

function same(value: ColumnValue): ColumnValue {
  return value;
}

export function uuidText(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

function readString(stored: unknown): string | undefined {
  return typeof stored === 'string' ? stored : undefined;
}
