import type { LogicalColumnType } from './column-type.js';

export type PlannedColumn = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  readonly isUnique: boolean;
  readonly isPrimaryKey: boolean;
  readonly isAutoIncrement: boolean;
  /** Never returned, filtered, sorted or written through the API, e.g. a password hash. */
  readonly isHidden: boolean;
  /** Returned, but never written through the API, e.g. a timestamp the database sets. */
  readonly isReadonly: boolean;
  readonly references?: {
    readonly table: string;
    readonly column: string;
    readonly onDelete: 'cascade';
  };
  readonly position: number;
};

export type PlannedTable = {
  readonly name: string;
  readonly description: string | null;
  readonly isSystem: boolean;
  readonly columns: readonly PlannedColumn[];
  readonly uniqueConstraints?: readonly (readonly string[])[];
};

/** A row of column_registry. */
export type StoredColumn = PlannedColumn & { readonly id: string };

/** A row of table_registry. `name` is also the name of the physical table. */
export type StoredTable = Omit<PlannedTable, 'columns'> & {
  readonly id: string;
  readonly version: number;
  readonly columns: readonly StoredColumn[];
};

/** Every registered table by name. References between tables are on their columns. */
export type SchemaOverview = ReadonlyMap<string, StoredTable>;

/** The `id` column, which every registered table has as its primary key. */
export function keyColumnOf(
  table: Pick<PlannedTable, 'name' | 'columns'>,
): PlannedColumn {
  const key = table.columns.find((column) => column.isPrimaryKey);
  if (key === undefined) {
    throw new Error(`${table.name} has no primary key column`);
  }
  return key;
}
