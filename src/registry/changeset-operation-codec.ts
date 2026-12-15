import { z } from 'zod';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import type { ChangesetOperation } from './changeset-operation.js';

const plannedColumnSchema = z.object({
  name: z.string(),
  type: z.enum(LOGICAL_COLUMN_TYPES),
  isRequired: z.boolean(),
  isUnique: z.boolean(),
  isPrimaryKey: z.boolean(),
  isAutoIncrement: z.boolean(),
  references: z
    .object({
      table: z.string(),
      column: z.string(),
      onDelete: z.literal('cascade'),
    })
    .optional(),
  position: z.number().int(),
});

const plannedTableSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  isSystem: z.boolean(),
  columns: z.array(plannedColumnSchema),
  uniqueConstraints: z.array(z.array(z.string())).optional(),
});

const operationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('createTable'), table: plannedTableSchema }),
  z.object({
    kind: z.literal('renameTable'),
    tableName: z.string(),
    newName: z.string(),
  }),
  z.object({ kind: z.literal('dropTable'), tableName: z.string() }),
  z.object({
    kind: z.literal('addColumn'),
    tableName: z.string(),
    column: plannedColumnSchema,
  }),
  z.object({
    kind: z.literal('renameColumn'),
    tableName: z.string(),
    columnName: z.string(),
    newName: z.string(),
  }),
  z.object({
    kind: z.literal('dropColumn'),
    tableName: z.string(),
    columnName: z.string(),
    foreignKey: z.string().nullable(),
  }),
]);

const operationsSchema = z.array(operationSchema);

export function encodeOperations(
  operations: readonly ChangesetOperation[],
): string {
  return JSON.stringify(operations);
}

export function decodeOperations(text: string): ChangesetOperation[] {
  return operationsSchema.parse(JSON.parse(text));
}
