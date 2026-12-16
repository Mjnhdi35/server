import { z } from 'zod';
import { identifierSchema } from '../registry/bootstrap-document.schema.js';
import {
  bigintInputSchema,
  COLUMN_TYPES,
  LOGICAL_COLUMN_TYPES,
  type LogicalColumnType,
} from '../registry/column-type.js';
import { VARCHAR_MAX_LENGTH } from '../database/column-limits.js';

export const KEY_TYPES = ['bigint', 'uuid'] as const;
export type KeyType = (typeof KEY_TYPES)[number];

export type UserColumnInput = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  readonly isUnique: boolean;
  readonly isHidden: boolean;
  readonly isReadonly: boolean;
};

const descriptionSchema = z.string().max(VARCHAR_MAX_LENGTH).nullable();

const columnRowSchema = z.strictObject({
  name: identifierSchema,
  column_type: z.enum(LOGICAL_COLUMN_TYPES),
  is_required: z.boolean().default(false),
  is_unique: z.boolean().default(false),
  is_hidden: z.boolean().default(false),
  is_readonly: z.boolean().default(false),
});

type ColumnRow = z.output<typeof columnRowSchema>;

function checkColumn(row: ColumnRow, context: z.RefinementCtx): void {
  if (row.is_unique && !COLUMN_TYPES[row.column_type].canBeKey) {
    context.addIssue({
      code: 'custom',
      path: ['is_unique'],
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
}

function toUserColumn(row: ColumnRow): UserColumnInput {
  return {
    name: row.name,
    type: row.column_type,
    isRequired: row.is_required,
    isUnique: row.is_unique,
    isHidden: row.is_hidden,
    isReadonly: row.is_readonly,
  };
}

export const createTableInputSchema = z.strictObject({
  name: identifierSchema,
  description: descriptionSchema.default(null),
  key_type: z.enum(KEY_TYPES).default('bigint'),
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

export const createColumnInputSchema = columnRowSchema
  .extend({ table_id: bigintInputSchema })
  .superRefine(checkColumn)
  .transform((row) => ({ tableId: row.table_id, column: toUserColumn(row) }));

export const updateTableInputSchema = z.strictObject({
  name: identifierSchema.optional(),
  description: descriptionSchema.optional(),
});

export const updateColumnInputSchema = z.strictObject({
  name: identifierSchema,
});

export type CreateTableInput = z.output<typeof createTableInputSchema>;
export type UpdateTableInput = z.output<typeof updateTableInputSchema>;

export const createRelationInputSchema = z
  .strictObject({
    many_table: identifierSchema,
    many_column: identifierSchema,
    one_table: identifierSchema,
    one_alias: identifierSchema.nullable().default(null),
  })
  .transform((row) => ({
    manyTable: row.many_table,
    manyColumn: row.many_column,
    oneTable: row.one_table,
    oneAlias: row.one_alias,
  }));

export const updateRelationInputSchema = z.strictObject({
  one_alias: identifierSchema.nullable(),
});
