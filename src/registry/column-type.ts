import { z } from 'zod';

export const LOGICAL_COLUMN_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
] as const;

export type LogicalColumnType = (typeof LOGICAL_COLUMN_TYPES)[number];

export type ColumnValue = string | number | boolean;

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
  readonly mysqlType: string;
  /** Checks a value sent by a client. */
  readonly input: z.ZodType<ColumnValue>;
  /** Converts a value returned by the driver, or returns undefined when it does not fit. */
  readonly read: (stored: unknown) => ColumnValue | undefined;
  /** Converts text from a query string. The result must still pass `input`. */
  readonly fromText: (text: string) => unknown;
  readonly canBeKey: boolean;
  readonly canAutoIncrement: boolean;
};

/**
 * The only place that defines what a column type is. DDL, validation, reading and filtering all
 * use it, so a new type is one new entry.
 */
export const COLUMN_TYPES: Readonly<
  Record<LogicalColumnType, ColumnTypeDefinition>
> = {
  string: {
    mysqlType: 'varchar(255)',
    input: z.string().max(255),
    read: readString,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: false,
  },
  integer: {
    mysqlType: 'int',
    input: z.int32(),
    read: (stored) => (typeof stored === 'number' ? stored : undefined),
    fromText: (text) => (/^-?\d+$/.test(text) ? Number(text) : undefined),
    canBeKey: true,
    canAutoIncrement: true,
  },
  bigint: {
    mysqlType: 'bigint unsigned',
    // A JSON number loses precision above 2^53, so larger ids must be sent, and all are returned,
    // as decimal strings.
    input: bigintInputSchema,
    read: (stored) =>
      typeof stored === 'string' || typeof stored === 'number'
        ? String(stored)
        : undefined,
    fromText: (text) => text,
    canBeKey: true,
    canAutoIncrement: true,
  },
  boolean: {
    mysqlType: 'tinyint(1)',
    input: z.boolean(),
    read: (stored) => (stored === 0 || stored === 1 ? stored === 1 : undefined),
    fromText: (text) =>
      text === 'true' || text === 'false' ? text === 'true' : undefined,
    canBeKey: true,
    canAutoIncrement: false,
  },
  text: {
    mysqlType: 'mediumtext',
    input: z.string(),
    read: readString,
    fromText: (text) => text,
    canBeKey: false,
    canAutoIncrement: false,
  },
};

function readString(stored: unknown): string | undefined {
  return typeof stored === 'string' ? stored : undefined;
}
