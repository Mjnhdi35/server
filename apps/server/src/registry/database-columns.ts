import type { Knex } from 'knex';
import { z } from '@monorepo/validation';
import { BusinessError } from '../common/errors/business-error.js';
import { databaseOf } from '../database/drop-tables.js';
import type { LogicalColumnType } from './column-type.js';
import {
  NO_LIMITS,
  type ColumnLimits,
  type PlannedColumn,
} from './table-definition.js';

/** What information_schema says about one column of a table. */
export type DatabaseColumn = {
  readonly dataType: string;
  readonly columnType: string;
  readonly isNullable: boolean;
  readonly hasDefault: boolean;
  readonly isAutoIncrement: boolean;
  readonly maxLength: number | null;
  readonly precision: number | null;
  readonly scale: number | null;
};

const nullableNumber = z.coerce.number().int().nullable();

const databaseColumnSchema = z
  .object({
    name: z.string(),
    data_type: z.string(),
    column_type: z.string(),
    is_nullable: z.enum(['YES', 'NO']),
    column_default: z.unknown(),
    extra: z.string(),
    max_length: nullableNumber,
    numeric_precision: nullableNumber,
    numeric_scale: nullableNumber,
  })
  .transform((row): [string, DatabaseColumn] => [
    row.name,
    {
      dataType: row.data_type.toLowerCase(),
      columnType: row.column_type.toLowerCase(),
      isNullable: row.is_nullable === 'YES',
      hasDefault:
        row.column_default !== null && row.column_default !== undefined,
      isAutoIncrement: row.extra.toLowerCase().includes('auto_increment'),
      maxLength: row.max_length,
      precision: row.numeric_precision,
      scale: row.numeric_scale,
    },
  ]);

export async function databaseColumnsOf(
  knex: Knex,
  tableName: string,
): Promise<ReadonlyMap<string, DatabaseColumn>> {
  const rows: unknown = await knex('information_schema.COLUMNS')
    .where({ TABLE_SCHEMA: databaseOf(knex), TABLE_NAME: tableName })
    .select(
      'COLUMN_NAME as name',
      'DATA_TYPE as data_type',
      'COLUMN_TYPE as column_type',
      'IS_NULLABLE as is_nullable',
      'COLUMN_DEFAULT as column_default',
      'EXTRA as extra',
      'CHARACTER_MAXIMUM_LENGTH as max_length',
      'NUMERIC_PRECISION as numeric_precision',
      'NUMERIC_SCALE as numeric_scale',
    );
  return new Map(z.array(databaseColumnSchema).parse(rows));
}

/** The column names of each unique index of a table, the primary key left out. */
export async function uniqueIndexesOf(
  knex: Knex,
  tableName: string,
): Promise<string[][]> {
  const rows = z
    .array(z.object({ index_name: z.string(), column_name: z.string() }))
    .parse(
      await knex('information_schema.STATISTICS')
        .where({
          TABLE_SCHEMA: databaseOf(knex),
          TABLE_NAME: tableName,
          NON_UNIQUE: 0,
        })
        .whereNot('INDEX_NAME', 'PRIMARY')
        .select('INDEX_NAME as index_name', 'COLUMN_NAME as column_name'),
    );
  const indexes = new Map<string, string[]>();
  for (const row of rows) {
    indexes.set(row.index_name, [
      ...(indexes.get(row.index_name) ?? []),
      row.column_name,
    ]);
  }
  return [...indexes.values()];
}

/** The database types each logical type may describe. */
function fitsType(type: LogicalColumnType, column: DatabaseColumn): boolean {
  switch (type) {
    case 'string':
      return ['varchar', 'char'].includes(column.dataType);
    case 'text':
      return [
        'varchar',
        'char',
        'tinytext',
        'text',
        'mediumtext',
        'longtext',
      ].includes(column.dataType);
    case 'integer':
      return ['tinyint', 'smallint', 'mediumint', 'int'].includes(
        column.dataType,
      );
    case 'bigint':
      return column.dataType === 'bigint';
    case 'boolean':
      return column.columnType.startsWith('tinyint(1)');
    case 'uuid':
      return column.dataType === 'binary' && column.maxLength === 16;
    case 'datetime':
      return ['datetime', 'timestamp'].includes(column.dataType);
    case 'decimal':
      return column.dataType === 'decimal';
    case 'enum':
      return column.dataType === 'enum';
  }
}

/** The values of `enum('a','b')`; MySQL doubles a quote inside a value. */
export function enumValuesOf(columnType: string): string[] {
  const list = /^enum\((.*)\)$/s.exec(columnType)?.[1] ?? '';
  return [...list.matchAll(/'((?:[^']|'')*)'/g)].map((match) =>
    (match[1] ?? '').replaceAll("''", "'"),
  );
}

type ColumnPlan = Pick<
  PlannedColumn,
  'name' | 'type' | 'isRequired' | 'isHidden' | 'isReadonly' | 'isAutoIncrement'
>;

/**
 * Checks a column against the database and returns what the database allows in it (ADR-0011). A
 * column the client cannot write needs a default or null; one it can write and the database
 * requires must be required.
 */
export function limitsFromDatabase(
  tableName: string,
  column: ColumnPlan,
  database: DatabaseColumn | undefined,
): ColumnLimits {
  const name = `${tableName}.${column.name}`;
  if (database === undefined) {
    throw new BusinessError(
      'COLUMN_NOT_IN_DATABASE',
      `${tableName} has no column named ${column.name}; create it with a migration first`,
    );
  }
  if (!fitsType(column.type, database)) {
    throw new BusinessError(
      'COLUMN_TYPE_MISMATCH',
      `${name} is ${database.columnType} in the database, which a ${column.type} column cannot describe`,
    );
  }
  const needsValue =
    !database.isNullable && !database.hasDefault && !database.isAutoIncrement;
  if (needsValue && (column.isHidden || column.isReadonly)) {
    throw new BusinessError(
      'COLUMN_NEEDS_DEFAULT',
      `${name} is NOT NULL without a default, so a hidden or read-only column could never be set`,
    );
  }
  if (needsValue && !column.isRequired) {
    throw new BusinessError(
      'COLUMN_MUST_BE_REQUIRED',
      `${name} is NOT NULL without a default; register it with is_required`,
    );
  }
  switch (column.type) {
    case 'string':
      return { ...NO_LIMITS, maxLength: database.maxLength };
    case 'decimal':
      return {
        ...NO_LIMITS,
        precision: database.precision,
        scale: database.scale,
      };
    case 'enum':
      return { ...NO_LIMITS, enumValues: enumValuesOf(database.columnType) };
    default:
      return NO_LIMITS;
  }
}

/** Every unique set of the table must be a unique index of the database. */
export function assertUniqueKeysInDatabase(
  tableName: string,
  columns: readonly Pick<PlannedColumn, 'name' | 'uniqueKey'>[],
  indexes: readonly (readonly string[])[],
): void {
  const keys = new Set(
    columns.flatMap((column) =>
      column.uniqueKey === null ? [] : [column.uniqueKey],
    ),
  );
  for (const key of keys) {
    const names = columns
      .filter((column) => column.uniqueKey === key)
      .map((column) => column.name)
      .sort();
    const found = indexes.some(
      (index) =>
        index.length === names.length &&
        [...index].sort().every((name, position) => name === names[position]),
    );
    if (!found) {
      throw new BusinessError(
        'UNIQUE_KEY_NOT_IN_DATABASE',
        `${tableName} has no unique index on (${names.join(', ')}); create it with a migration first`,
      );
    }
  }
}

/** The soft-delete column must be a nullable, read-only, optional datetime (ADR-0011). */
export function assertSoftDeleteColumn(
  tableName: string,
  columnName: string,
  columns: readonly Pick<
    PlannedColumn,
    'name' | 'type' | 'isRequired' | 'isReadonly'
  >[],
): void {
  const column = columns.find((candidate) => candidate.name === columnName);
  if (
    column === undefined ||
    column.type !== 'datetime' ||
    !column.isReadonly ||
    column.isRequired
  ) {
    throw new BusinessError(
      'SOFT_DELETE_COLUMN_INVALID',
      `${tableName}.${columnName} must be a registered, read-only, optional datetime column to mark deleted rows`,
    );
  }
}
