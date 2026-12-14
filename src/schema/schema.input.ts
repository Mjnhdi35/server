import { z } from 'zod';

export const USER_COLUMN_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
] as const;

export const userColumnInputSchema = z.strictObject({
  name: z.string(),
  type: z.enum(USER_COLUMN_TYPES),
  isRequired: z.boolean().default(false),
  isUnique: z.boolean().default(false),
});

export const createTableInputSchema = z.strictObject({
  name: z.string(),
  description: z.string().max(255).nullable().default(null),
  columns: z.array(userColumnInputSchema).default([]),
});

export const dryRunQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type UserColumnInput = z.output<typeof userColumnInputSchema>;
export type CreateTableInput = z.output<typeof createTableInputSchema>;
