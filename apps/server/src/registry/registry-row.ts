import { z } from '@monorepo/validation';
import { LOGICAL_COLUMN_TYPES } from './column-type.js';
import {
  COLUMN_FORMATS,
  DELETE_RULES,
  type PlannedColumn,
  type SchemaOverview,
  type StoredColumn,
  type StoredRelation,
  type StoredTable,
} from './table-definition.js';

const flagFromDatabase = z
  .union([z.literal(0), z.literal(1)])
  .transform((value) => value === 1);

/** MySQL returns a bigint as a number or a string, depending on its size. */
const idFromDatabase = z.union([z.string(), z.int()]).transform(String);

/** The app writes `enum_values` as a JSON array of strings. */
const enumValuesFromDatabase = z
  .string()
  .transform((text): unknown => JSON.parse(text))
  .pipe(z.array(z.string()))
  .nullable();

export const tableRowSchema = z
  .object({
    id: idFromDatabase,
    name: z.string(),
    description: z.string().nullable(),
    is_system: flagFromDatabase,
    version: z.number().int(),
    primary_column_id: idFromDatabase.nullable(),
    label: z.string().nullable(),
    soft_delete_column_id: idFromDatabase.nullable(),
  })
  .transform((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isSystem: row.is_system,
    version: row.version,
    primaryColumnId: row.primary_column_id,
    label: row.label,
    softDeleteColumnId: row.soft_delete_column_id,
  }));

const fieldRowBase = {
  id: idFromDatabase,
  table_name: z.string(),
  name: z.string(),
  position: z.number().int(),
  label: z.string().nullable(),
};

/** A row of column_registry: a column, or an alias that reads a relation from its other side. */
export const fieldRowSchema = z.discriminatedUnion('kind', [
  z
    .object({
      ...fieldRowBase,
      kind: z.literal('column'),
      column_type: z.enum(LOGICAL_COLUMN_TYPES),
      is_required: flagFromDatabase,
      is_auto_increment: flagFromDatabase,
      is_hidden: flagFromDatabase,
      is_readonly: flagFromDatabase,
      unique_key: z.string().nullable(),
      references_table_id: idFromDatabase.nullable(),
      on_delete: z.enum(DELETE_RULES).nullable(),
      max_length: z.number().int().nullable(),
      numeric_precision: z.number().int().nullable(),
      numeric_scale: z.number().int().nullable(),
      enum_values: enumValuesFromDatabase,
      format: z.enum(COLUMN_FORMATS).nullable(),
    })
    .transform((row) => ({
      kind: row.kind,
      id: row.id,
      tableName: row.table_name,
      name: row.name,
      type: row.column_type,
      isRequired: row.is_required,
      uniqueKey: row.unique_key,
      isAutoIncrement: row.is_auto_increment,
      isHidden: row.is_hidden,
      isReadonly: row.is_readonly,
      position: row.position,
      referencesTableId: row.references_table_id,
      onDelete: row.on_delete,
      limits: {
        maxLength: row.max_length,
        precision: row.numeric_precision,
        scale: row.numeric_scale,
        enumValues: row.enum_values,
      },
      format: row.format,
      label: row.label,
    })),
  z
    .object({
      ...fieldRowBase,
      kind: z.literal('alias'),
      inverse_of_column_id: idFromDatabase,
    })
    .transform((row) => ({
      kind: row.kind,
      id: row.id,
      tableName: row.table_name,
      name: row.name,
      inverseOfColumnId: row.inverse_of_column_id,
    })),
]);

export type TableRow = z.output<typeof tableRowSchema>;
export type FieldRow = z.output<typeof fieldRowSchema>;
type ColumnRow = Extract<FieldRow, { kind: 'column' }>;
type AliasRow = Extract<FieldRow, { kind: 'alias' }>;

/** Builds every registered table from the rows of table_registry and column_registry. */
export function schemaFromRows(
  tables: readonly TableRow[],
  fields: readonly FieldRow[],
): SchemaOverview {
  const tableNames = new Map(tables.map((table) => [table.id, table.name]));
  const columns = fields.filter(
    (field): field is ColumnRow => field.kind === 'column',
  );
  const aliases = fields.filter(
    (field): field is AliasRow => field.kind === 'alias',
  );
  const relations = columns.flatMap((column): StoredRelation[] => {
    if (column.referencesTableId === null) {
      return [];
    }
    const oneTable = tableNames.get(column.referencesTableId);
    if (oneTable === undefined || column.onDelete === null) {
      throw new Error(
        `${column.tableName}.${column.name} has an incomplete relation`,
      );
    }
    const alias = aliases.find(
      (candidate) => candidate.inverseOfColumnId === column.id,
    );
    return [
      {
        id: column.id,
        manyTable: column.tableName,
        manyColumn: column.name,
        oneTable,
        oneAlias: alias?.name ?? null,
        aliasId: alias?.id ?? null,
        onDelete: column.onDelete,
      },
    ];
  });
  return new Map(
    tables.map((table): [string, StoredTable] => [
      table.name,
      {
        id: table.id,
        name: table.name,
        description: table.description,
        isSystem: table.isSystem,
        label: table.label,
        softDeleteColumn:
          columns.find((column) => column.id === table.softDeleteColumnId)
            ?.name ?? null,
        version: table.version,
        columns: columns
          .filter((column) => column.tableName === table.name)
          .map((column) => toStoredColumn(column, table.primaryColumnId)),
        relations: relations.filter(
          (relation) =>
            relation.manyTable === table.name ||
            relation.oneTable === table.name,
        ),
      },
    ]),
  );
}

function toStoredColumn(
  row: ColumnRow,
  primaryColumnId: string | null,
): StoredColumn {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    isRequired: row.isRequired,
    uniqueKey: row.uniqueKey,
    isPrimaryKey: row.id === primaryColumnId,
    isAutoIncrement: row.isAutoIncrement,
    isHidden: row.isHidden,
    isReadonly: row.isReadonly,
    position: row.position,
    limits: row.limits,
    format: row.format,
    label: row.label,
  };
}

export function columnInsertRow(tableId: string, column: PlannedColumn) {
  return {
    table_id: tableId,
    name: column.name,
    kind: 'column',
    column_type: column.type,
    is_required: column.isRequired,
    is_auto_increment: column.isAutoIncrement,
    is_hidden: column.isHidden,
    is_readonly: column.isReadonly,
    unique_key: column.uniqueKey,
    position: column.position,
    max_length: column.limits.maxLength,
    numeric_precision: column.limits.precision,
    numeric_scale: column.limits.scale,
    enum_values:
      column.limits.enumValues === null
        ? null
        : JSON.stringify(column.limits.enumValues),
    format: column.format,
    label: column.label,
  };
}

export function aliasInsertRow(
  tableId: string,
  name: string,
  inverseOfColumnId: string,
  position: number,
) {
  return {
    table_id: tableId,
    name,
    kind: 'alias',
    column_type: null,
    is_required: false,
    is_auto_increment: false,
    is_hidden: false,
    is_readonly: false,
    inverse_of_column_id: inverseOfColumnId,
    position,
  };
}
