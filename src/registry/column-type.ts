export const LOGICAL_COLUMN_TYPES = [
  'string',
  'integer',
  'bigint',
  'boolean',
  'text',
] as const;

export type LogicalColumnType = (typeof LOGICAL_COLUMN_TYPES)[number];
