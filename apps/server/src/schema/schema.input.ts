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

export const createTableInputSchema = z.strictObject({
  name: identifierSchema,
  description: descriptionSchema.default(null),
  label: labelSchema.default(null),
  key_type: z.enum(KEY_TYPES).default('bigint'),
  soft_delete_column: identifierSchema.nullable().default(null),
  columns: z
    .array(columnRowSchema.superRefine(checkColumn).transform(toUserColumn))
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
  label: labelSchema.optional(),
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
