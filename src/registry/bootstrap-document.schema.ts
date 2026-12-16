import { z } from 'zod';
import { COLUMN_TYPES, LOGICAL_COLUMN_TYPES } from './column-type.js';
import { SYSTEM_TABLE_NAMES } from './system-tables.js';
import {
  IDENTIFIER_MAX_LENGTH,
  VARCHAR_MAX_LENGTH,
} from '../database/column-limits.js';

export const identifierSchema = z
  .string()
  .max(IDENTIFIER_MAX_LENGTH)
  .regex(/^[a-z][a-z0-9_]*$/, {
    message: 'Names must be lowercase snake_case identifiers',
  });

const referenceSchema = z.strictObject({
  table: identifierSchema,
  column: identifierSchema,
  onDelete: z.literal('cascade'),
});

const columnSchema = z
  .strictObject({
    name: identifierSchema,
    type: z.enum(LOGICAL_COLUMN_TYPES),
    isRequired: z.boolean().default(false),
    isUnique: z.boolean().default(false),
    isPrimaryKey: z.boolean().default(false),
    isAutoIncrement: z.boolean().default(false),
    isHidden: z.boolean().default(false),
    isReadonly: z.boolean().default(false),
    references: referenceSchema.optional(),
  })
  .superRefine((column, context) => {
    if (column.isAutoIncrement && !COLUMN_TYPES[column.type].canAutoIncrement) {
      context.addIssue({
        code: 'custom',
        message: `Auto increment is allowed only on integer or bigint columns: ${column.name}`,
        path: ['isAutoIncrement'],
      });
    }
    if (
      !COLUMN_TYPES[column.type].canBeKey &&
      (column.isUnique || column.isPrimaryKey)
    ) {
      context.addIssue({
        code: 'custom',
        message: `A ${column.type} column cannot be unique or a primary key: ${column.name}`,
        path: ['type'],
      });
    }
  })
  .transform((column) => ({
    ...column,
    isRequired: column.isRequired || column.isPrimaryKey,
  }));

const tableSchema = z
  .strictObject({
    name: identifierSchema,
    description: z.string().max(VARCHAR_MAX_LENGTH).nullable().default(null),
    isSystem: z.boolean().default(false),
    columns: z.array(columnSchema).min(1),
    uniqueConstraints: z.array(z.array(identifierSchema).min(1)).optional(),
  })
  .superRefine((table, context) => {
    const duplicates = duplicatesOf(table.columns.map((column) => column.name));
    if (duplicates.length > 0) {
      context.addIssue({
        code: 'custom',
        message: `Column names must be unique in table ${table.name}: ${duplicates.join(', ')}`,
        path: ['columns'],
      });
    }

    for (const constraint of table.uniqueConstraints ?? []) {
      const missing = constraint.find(
        (name) => !table.columns.some((column) => column.name === name),
      );
      if (missing !== undefined) {
        context.addIssue({
          code: 'custom',
          message: `Unique constraint on ${table.name} refers to a missing column: ${missing}`,
          path: ['uniqueConstraints'],
        });
      }
    }

    const primaryKeyCount = table.columns.filter(
      (column) => column.isPrimaryKey,
    ).length;
    if (primaryKeyCount > 1) {
      context.addIssue({
        code: 'custom',
        message: `A table can have at most one primary key column: ${table.name}`,
        path: ['columns'],
      });
    }
  });

export const bootstrapDocumentSchema = z
  .strictObject({
    format: z.literal(1),
    tables: z.array(tableSchema),
  })
  .superRefine((document, context) => {
    for (const name of duplicatesOf(
      document.tables.map((table) => table.name),
    )) {
      context.addIssue({
        code: 'custom',
        message: `Table names must be unique: ${name}`,
        path: ['tables'],
      });
    }

    for (const table of document.tables) {
      if (!table.isSystem && SYSTEM_TABLE_NAMES.has(table.name)) {
        context.addIssue({
          code: 'custom',
          message: `Table name ${table.name} is reserved for a system table`,
          path: ['tables'],
        });
      }
    }

    for (const table of document.tables) {
      for (const column of table.columns) {
        if (!column.references) continue;
        if (
          !hasColumn(
            document,
            column.references.table,
            column.references.column,
          )
        ) {
          context.addIssue({
            code: 'custom',
            message: `Reference from ${table.name}.${column.name} points to a missing column: ${column.references.table}.${column.references.column}`,
            path: ['tables'],
          });
        }
      }
    }
  });

export type BootstrapDocument = z.infer<typeof bootstrapDocumentSchema>;

function duplicatesOf(names: readonly string[]): string[] {
  const duplicates = names.filter(
    (name, index) => names.indexOf(name) !== index,
  );
  return [...new Set(duplicates)];
}

function hasColumn(
  document: BootstrapDocument,
  tableName: string,
  columnName: string,
): boolean {
  return document.tables.some(
    (table) =>
      table.name === tableName &&
      table.columns.some((column) => column.name === columnName),
  );
}
