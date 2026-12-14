import { z } from 'zod';
import { identifierSchema } from '../registry/bootstrap-document.schema.js';
import { LOGICAL_COLUMN_TYPES } from '../registry/column-type.js';

export const userColumnInputSchema = z.strictObject({
  name: identifierSchema,
  type: z.enum(LOGICAL_COLUMN_TYPES),
  isRequired: z.boolean().default(false),
  isUnique: z.boolean().default(false),
});

export const createTableInputSchema = z.strictObject({
  name: identifierSchema,
  description: z.string().max(255).nullable().default(null),
  columns: z.array(userColumnInputSchema).default([]),
});

/** The same column, written as a row of column_registry. */
export const columnRegistryRowSchema = z
  .strictObject({
    table_id: z.string(),
    name: identifierSchema,
    column_type: z.enum(LOGICAL_COLUMN_TYPES),
    is_required: z.boolean().default(false),
    is_unique: z.boolean().default(false),
  })
  .transform((row) => ({
    tableId: row.table_id,
    column: {
      name: row.name,
      type: row.column_type,
      isRequired: row.is_required,
      isUnique: row.is_unique,
    },
  }));

export const dryRunQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type UserColumnInput = z.output<typeof userColumnInputSchema>;
export type CreateTableInput = z.output<typeof createTableInputSchema>;
