import { z } from '@monorepo/validation';
import { identifierSchema } from '../registry/bootstrap-document.schema.js';
import {
  bigintInputSchema,
  COLUMN_TYPES,
  LOGICAL_COLUMN_TYPES,
  type LogicalColumnType,
} from '../registry/column-type.js';
import { VARCHAR_MAX_LENGTH } from '../database/column-limits.js';
import {
  COLUMN_FORMATS,
  type ColumnFormat,
} from '../registry/table-definition.js';
import { DEFAULT_PRECISION } from './column-defaults.js';

export const KEY_TYPES = ['bigint', 'uuid'] as const;
export type KeyType = (typeof KEY_TYPES)[number];

export type UserColumnInput = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  readonly uniqueKey: string | null;
  readonly isHidden: boolean;
  readonly isReadonly: boolean;
  readonly format: ColumnFormat | null;
  readonly label: string | null;
};

export type NewColumnInput = UserColumnInput & {
  readonly maxLength: number | null;
  readonly precision: number | null;
  readonly scale: number | null;
  readonly enumValues: readonly string[] | null;
};

const labelSchema = z.string().trim().min(1).max(VARCHAR_MAX_LENGTH).nullable();
const formatSchema = z.enum(COLUMN_FORMATS).nullable();

const descriptionSchema = z.string().max(VARCHAR_MAX_LENGTH).nullable();

const columnRowSchema = z.strictObject({
  name: identifierSchema,
  column_type: z.enum(LOGICAL_COLUMN_TYPES),
  is_required: z.boolean().default(false),
  unique_key: identifierSchema.nullable().default(null),
  is_hidden: z.boolean().default(false),
  is_readonly: z.boolean().default(false),
  format: formatSchema.default(null),
  label: labelSchema.default(null),
});

type ColumnRow = z.output<typeof columnRowSchema>;

function checkColumn(row: ColumnRow, context: z.RefinementCtx): void {
  if (row.unique_key !== null && !COLUMN_TYPES[row.column_type].canBeKey) {
    context.addIssue({
      code: 'custom',
      path: ['unique_key'],
      message: 'This column type cannot be unique',
    });
  }
  if (row.is_hidden && row.is_required) {
    context.addIssue({
      code: 'custom',
      path: ['is_hidden'],
      message:
        'A required column cannot be hidden, because no client could set it',
    });
  }
  if (row.format !== null && row.column_type !== 'string') {
    context.addIssue({
      code: 'custom',
      path: ['format'],
      message: 'Only a string column can have a format',
    });
  }
}

function toUserColumn(row: ColumnRow): UserColumnInput {
  return {
    name: row.name,
    type: row.column_type,
    isRequired: row.is_required,
    uniqueKey: row.unique_key,
    isHidden: row.is_hidden,
    isReadonly: row.is_readonly,
    format: row.format,
    label: row.label,
  };
}

/** MySQL's own limits of `decimal(precision, scale)`. */
const MAX_PRECISION = 65;
const MAX_SCALE = 30;

/** Knex writes enum values into the DDL without escaping them, so quotes are refused. */
const enumValueSchema = z
  .string()
  .trim()
  .min(1)
  .max(VARCHAR_MAX_LENGTH)
  .regex(/^[^'"\\]*$/, {
    message: 'An enum value cannot hold a quote or a backslash',
  });

/** A column of a table that is being created, so its database type can be chosen. */
const newColumnSchema = columnRowSchema
  .extend({
    max_length: z.int().min(1).max(VARCHAR_MAX_LENGTH).optional(),
    precision: z.int().min(1).max(MAX_PRECISION).optional(),
    scale: z.int().min(0).max(MAX_SCALE).optional(),
    enum_values: z
      .array(enumValueSchema)
      .min(1)
      .refine(
        (values) =>
          new Set(values.map((value) => value.toLowerCase())).size ===
          values.length,
        { message: 'Enum values must be unique, ignoring case' },
      )
      .optional(),
  })
  .superRefine(checkColumn)
  .superRefine((row, context) => {
    const reject = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (row.max_length !== undefined && row.column_type !== 'string') {
      reject('max_length', 'Only a string column has a max_length');
    }
    const isDecimal = row.column_type === 'decimal';
    if (row.precision !== undefined && !isDecimal) {
      reject('precision', 'Only a decimal column has a precision');
    }
    if (row.scale !== undefined && !isDecimal) {
      reject('scale', 'Only a decimal column has a scale');
    }
    if ((row.scale ?? 0) > (row.precision ?? DEFAULT_PRECISION)) {
      reject('scale', 'The scale cannot exceed the precision');
    }
    if ((row.column_type === 'enum') !== (row.enum_values !== undefined)) {
      reject('enum_values', 'An enum column, and only that, needs enum_values');
    }
    if (row.is_readonly && row.is_required) {
      reject(
        'is_readonly',
        'A required column cannot be read-only, because it has no default',
      );
    }
  })
  .transform((row): NewColumnInput => ({
    ...toUserColumn(row),
    maxLength: row.max_length ?? null,
    precision: row.precision ?? null,
    scale: row.scale ?? null,
    enumValues: row.enum_values ?? null,
  }));

export const createTableInputSchema = z.strictObject({
  name: identifierSchema,
  description: descriptionSchema.default(null),
  display_name: labelSchema.default(null),
  is_singleton: z.boolean().default(false),
  is_hidden: z.boolean().default(false),
  sort: z.int32().nullable().default(null),
  key_type: z.enum(KEY_TYPES).default('bigint'),
  soft_delete_column: identifierSchema.nullable().default(null),
  columns: z
    .array(newColumnSchema)
    .default([])
    .refine(
      (columns) =>
        new Set(['id', ...columns.map((column) => column.name)]).size ===
        columns.length + 1,
      { message: 'Column names must be unique, and id already exists' },
    ),
});

export const FIELD_KINDS = ['column', 'alias'] as const;

/** Reads only `kind`, so the writer can pick the schema for the rest of the body. */
export const fieldKindSchema = z.looseObject({
  kind: z.enum(FIELD_KINDS).default('column'),
});

export const createColumnInputSchema = columnRowSchema
  .extend({
    table_id: bigintInputSchema,
    kind: z.literal('column').optional(),
  })
  .superRefine(checkColumn)
  .transform((row) => ({ tableId: row.table_id, column: toUserColumn(row) }));

export const createAliasInputSchema = z
  .strictObject({
    table_id: bigintInputSchema,
    name: identifierSchema,
    kind: z.literal('alias'),
    inverse_of_column_id: bigintInputSchema,
  })
  .transform((row) => ({
    tableId: row.table_id,
    name: row.name,
    inverseOfColumnId: row.inverse_of_column_id,
  }));

export const updateTableInputSchema = z.strictObject({
  name: identifierSchema.optional(),
  description: descriptionSchema.optional(),
  display_name: labelSchema.optional(),
  is_singleton: z.boolean().optional(),
  is_hidden: z.boolean().optional(),
  sort: z.int32().nullable().optional(),
  soft_delete_column_id: bigintInputSchema.nullable().optional(),
});

/** Limits such as `max_length` come from the database and are not accepted here (ADR-0011). */
export const updateFieldInputSchema = z
  .strictObject({
    name: identifierSchema.optional(),
    references_table_id: bigintInputSchema.nullable().optional(),
    label: labelSchema.optional(),
    format: formatSchema.optional(),
  })
  .refine((row) => Object.values(row).some((value) => value !== undefined), {
    message: 'Send name, references_table_id, label or format',
  });

export type CreateTableInput = z.output<typeof createTableInputSchema>;
export type UpdateTableInput = z.output<typeof updateTableInputSchema>;
