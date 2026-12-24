import { z } from '@monorepo/validation';
import document from './bootstrap.json' with { type: 'json' };
import { BootstrapModel, ColumnModel, TableModel } from './models.js';
import {
  COLUMN_TYPES,
  LOGICAL_COLUMN_TYPES,
} from '../../registry/column-type.js';
import { SYSTEM_TABLE_NAMES } from '../../registry/system-tables.js';
import {
  PRIMARY_KEY_COLUMN,
  COLUMN_FORMATS,
  DELETE_RULES,
  type PlannedRelation,
} from '../../registry/table-definition.js';
import {
  IDENTIFIER_MAX_LENGTH,
  VARCHAR_MAX_LENGTH,
} from '../../database/column-limits.js';

export const identifierSchema = z
  .string()
  .max(IDENTIFIER_MAX_LENGTH)
  .regex(/^[a-z][a-z0-9_]*$/, {
    message: 'Names must be lowercase snake_case identifiers',
  });

const columnSchema = z
  .strictObject({
    name: identifierSchema,
    type: z.enum(LOGICAL_COLUMN_TYPES),
    isRequired: z.boolean().default(false),
    uniqueKey: identifierSchema.nullable().default(null),
    isPrimaryKey: z.boolean().default(false),
    isAutoIncrement: z.boolean().default(false),
    isHidden: z.boolean().default(false),
    isReadonly: z.boolean().default(false),
    format: z.enum(COLUMN_FORMATS).nullable().default(null),
    label: z.string().max(VARCHAR_MAX_LENGTH).nullable().default(null),
    maxLength: z.int().positive().nullable().default(null),
    textSize: z.literal('medium').nullable().default(null),
    integerSize: z.literal('tiny').nullable().default(null),
    unsigned: z.boolean().default(false),
    default: z.union([z.string(), z.boolean()]).nullable().default(null),
    oneOf: z
      .array(z.string().regex(/^[a-z_]+$/))
      .min(1)
      .nullable()
      .default(null),
  })
  .superRefine((column, context) => {
    if (column.isPrimaryKey && column.name !== PRIMARY_KEY_COLUMN) {
      context.addIssue({
        code: 'custom',
        message: `The primary key column is named ${PRIMARY_KEY_COLUMN}: ${column.name}`,
        path: ['name'],
      });
    }
    if (column.isAutoIncrement && !COLUMN_TYPES[column.type].canAutoIncrement) {
      context.addIssue({
        code: 'custom',
        message: `Auto increment is allowed only on integer or bigint columns: ${column.name}`,
        path: ['isAutoIncrement'],
      });
    }
    if (
      !COLUMN_TYPES[column.type].canBeKey &&
      (column.uniqueKey !== null || column.isPrimaryKey)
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

const foreignKeySchema = z.strictObject({
  name: z.string().regex(/^FK_[a-z_]+$/),
  columns: z.array(identifierSchema).min(2),
  references: identifierSchema,
  referencedColumns: z.array(identifierSchema).min(2),
  onDelete: z.enum(DELETE_RULES),
});

const tableSchema = z
  .strictObject({
    name: identifierSchema,
    description: z.string().max(VARCHAR_MAX_LENGTH).nullable().default(null),
    isSystem: z.boolean().default(false),
    displayName: z.string().max(VARCHAR_MAX_LENGTH).nullable().default(null),
    softDeleteColumn: identifierSchema.nullable().default(null),
    columns: z.array(columnSchema).min(1),
    uniques: z.array(z.array(identifierSchema).min(2)).default([]),
    foreignKeys: z.array(foreignKeySchema).default([]),
  })
  .superRefine((table, context) => {
    if (
      table.softDeleteColumn !== null &&
      !table.columns.some(
        (column) =>
          column.name === table.softDeleteColumn &&
          column.type === 'datetime' &&
          column.isReadonly &&
          !column.isRequired,
      )
    ) {
      context.addIssue({
        code: 'custom',
        message: `The soft-delete column of ${table.name} must be one of its read-only, optional datetime columns`,
        path: ['softDeleteColumn'],
      });
    }
    const duplicates = duplicatesOf(table.columns.map((column) => column.name));
    if (duplicates.length > 0) {
      context.addIssue({
        code: 'custom',
        message: `Column names must be unique in table ${table.name}: ${duplicates.join(', ')}`,
        path: ['columns'],
      });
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

const relationSchema = z
  .strictObject({
    table: identifierSchema,
    column: identifierSchema,
    references: identifierSchema,
    alias: identifierSchema.nullable().default(null),
    onDelete: z.enum(DELETE_RULES),
  })
  .transform((relation): PlannedRelation => ({
    manyTable: relation.table,
    manyColumn: relation.column,
    oneTable: relation.references,
    oneAlias: relation.alias,
    onDelete: relation.onDelete,
  }));

export const bootstrapDocumentSchema = z
  .strictObject({
    format: z.literal(6),
    tables: z.array(tableSchema),
    relations: z.array(relationSchema).default([]),
    roles: z
      .array(
        z.strictObject({
          id: z.uuid(),
          name: z.string().min(1),
          isAdmin: z.boolean(),
        }),
      )
      .default([]),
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

    for (const [index, relation] of document.relations.entries()) {
      const problem = relationProblem(document, relation);
      if (problem !== null) {
        context.addIssue({
          code: 'custom',
          message: problem,
          path: ['relations', index],
        });
      }
    }
  });

export type BootstrapDocument = z.infer<typeof bootstrapDocumentSchema>;

/** Reads bootstrap.json, checks it and builds the model. */
export function loadBootstrapDocument(): BootstrapModel {
  const { tables, relations, roles } = bootstrapDocumentSchema.parse(document);
  return new BootstrapModel(
    tables.map(
      (table) =>
        new TableModel({
          ...table,
          columns: table.columns.map((column) => new ColumnModel(column)),
        }),
    ),
    relations,
    roles,
  );
}

function duplicatesOf(names: readonly string[]): string[] {
  const duplicates = names.filter(
    (name, index) => names.indexOf(name) !== index,
  );
  return [...new Set(duplicates)];
}

function relationProblem(
  document: Pick<BootstrapDocument, 'tables' | 'relations'>,
  relation: PlannedRelation,
): string | null {
  const name = `${relation.manyTable}.${relation.manyColumn}`;
  const column = document.tables
    .find((table) => table.name === relation.manyTable)
    ?.columns.find((candidate) => candidate.name === relation.manyColumn);
  if (column === undefined) {
    return `Relation ${name} starts at a missing column`;
  }
  const target = document.tables.find(
    (table) => table.name === relation.oneTable,
  );
  const key = target?.columns.find((candidate) => candidate.isPrimaryKey);
  if (target === undefined || key === undefined) {
    return `Relation ${name} points to a table without a primary key: ${relation.oneTable}`;
  }
  if (column.type !== key.type) {
    return `Relation ${name} is a ${column.type} column, but ${relation.oneTable}.${key.name} is a ${key.type}`;
  }
  if (relation.onDelete === 'set_null' && column.isRequired) {
    return `Relation ${name} sets null on delete, but the column is required`;
  }
  const others = document.relations.filter((other) => other !== relation);
  if (
    others.some(
      (other) =>
        other.manyTable === relation.manyTable &&
        other.manyColumn === relation.manyColumn,
    )
  ) {
    return `Column ${name} has more than one relation`;
  }
  const alias = relation.oneAlias;
  if (alias === null) {
    return null;
  }
  if (
    target.columns.some((candidate) => candidate.name === alias) ||
    others.some(
      (other) =>
        other.oneTable === relation.oneTable && other.oneAlias === alias,
    )
  ) {
    return `Alias ${relation.oneTable}.${alias} is already a column or another alias`;
  }
  return null;
}
