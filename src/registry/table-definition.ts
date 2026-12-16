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
  readonly position: number;
};

export type PlannedTable = {
  readonly name: string;
  readonly description: string | null;
  readonly isSystem: boolean;
  readonly columns: readonly PlannedColumn[];
  readonly uniqueConstraints?: readonly (readonly string[])[];
};

/**
 * A foreign key from `manyTable.manyColumn` to the `id` of `oneTable`, created by a migration.
 * `oneAlias` names the field on `oneTable` that reads the records pointing to it (ADR-0009).
 */
export type PlannedRelation = {
  readonly manyTable: string;
  readonly manyColumn: string;
  readonly oneTable: string;
  readonly oneAlias: string | null;
};

/** A row of relation_registry. */
export type StoredRelation = PlannedRelation & { readonly id: string };

/** A row of column_registry. */
export type StoredColumn = PlannedColumn & { readonly id: string };

/** A row of table_registry. `name` is also the name of the physical table. */
export type StoredTable = Omit<PlannedTable, 'columns'> & {
  readonly id: string;
  readonly version: number;
  readonly columns: readonly StoredColumn[];
  /** Every relation that starts or ends at this table. */
  readonly relations: readonly StoredRelation[];
};

/** Every registered table by name. */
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

/** The relation whose foreign key is this column, if any. */
export function referenceOf(
  table: Pick<StoredTable, 'name' | 'relations'>,
  columnName: string,
): StoredRelation | undefined {
  return table.relations.find(
    (relation) =>
      relation.manyTable === table.name && relation.manyColumn === columnName,
  );
}

/** The relation that this table reads from the other side under `alias`, if any. */
export function aliasOf(
  table: Pick<StoredTable, 'name' | 'relations'>,
  alias: string,
): StoredRelation | undefined {
  return table.relations.find(
    (relation) =>
      relation.oneTable === table.name && relation.oneAlias === alias,
  );
}

/** Every registered relation, once. */
export function relationsOf(schema: SchemaOverview): StoredRelation[] {
  const relations = new Map<string, StoredRelation>();
  for (const table of schema.values()) {
    for (const relation of table.relations) {
      relations.set(relation.id, relation);
    }
  }
  return [...relations.values()];
}

/**
 * The tables that the paths of a `fields` parameter read through relations. A name that is not a
 * relation ends its path; the query parser rejects what is not valid.
 */
export function tablesReadThrough(
  schema: SchemaOverview,
  tableName: string,
  fields: string,
): string[] {
  const tables = new Set<string>();
  for (const path of fields.split(',')) {
    let table = schema.get(tableName);
    const names = path.trim().split('.');
    for (const [index, name] of names.entries()) {
      if (table === undefined) {
        break;
      }
      const isLast = index === names.length - 1;
      const reference = isLast ? undefined : referenceOf(table, name);
      const next = reference?.oneTable ?? aliasOf(table, name)?.manyTable;
      if (next === undefined) {
        break;
      }
      tables.add(next);
      table = schema.get(next);
    }
  }
  return [...tables];
}
