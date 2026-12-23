import type { LogicalColumnType } from './column-type.js';

export const COLUMN_FORMATS = ['email'] as const;

export type ColumnFormat = (typeof COLUMN_FORMATS)[number];

/** What the database allows in a column, read when the column is registered (ADR-0011). */
export type ColumnLimits = {
  readonly maxLength: number | null;
  readonly precision: number | null;
  readonly scale: number | null;
  readonly enumValues: readonly string[] | null;
};

export const NO_LIMITS: ColumnLimits = {
  maxLength: null,
  precision: null,
  scale: null,
  enumValues: null,
};

export type PlannedColumn = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  /** Columns of one table with the same key form one unique set (ADR-0010). */
  readonly uniqueKey: string | null;
  readonly isPrimaryKey: boolean;
  readonly isAutoIncrement: boolean;
  /** Never returned, filtered, sorted or written through the API, e.g. a password hash. */
  readonly isHidden: boolean;
  /** Returned, but never written through the API, e.g. a timestamp the database sets. */
  readonly isReadonly: boolean;
  readonly position: number;
  readonly limits: ColumnLimits;
  readonly format: ColumnFormat | null;
  /** The name an admin UI shows. */
  readonly label: string | null;
};

/** The primary key of every table (ADR-0014). */
export const PRIMARY_KEY_COLUMN = 'id';

/** What table_registry records about a table beyond its structure. Unset keys take defaults. */
export type TableSettings = {
  readonly isSingleton: boolean;
  readonly isHidden: boolean;
  readonly sort: number | null;
  /** The id of the user who created the table. */
  readonly createdBy: string | null;
};

export type PlannedTable = {
  readonly name: string;
  readonly description: string | null;
  readonly isSystem: boolean;
  /** The name an admin UI shows; `name` when null. */
  readonly displayName: string | null;
  /** A nullable datetime column; a row where it is set counts as deleted (ADR-0011). */
  readonly softDeleteColumn: string | null;
  readonly columns: readonly PlannedColumn[];
};

export const DELETE_RULES = ['restrict', 'cascade', 'set_null'] as const;

export type DeleteRule = (typeof DELETE_RULES)[number];

/**
 * A foreign key from `manyTable.manyColumn` to the `id` of `oneTable`, created by a migration.
 * `oneAlias` names the field on `oneTable` that reads the records pointing to it (ADR-0009).
 * `onDelete` is the rule of that foreign key.
 */
export type PlannedRelation = {
  readonly manyTable: string;
  readonly manyColumn: string;
  readonly oneTable: string;
  readonly oneAlias: string | null;
  readonly onDelete: DeleteRule;
};

/**
 * A relation as column_registry stores it (ADR-0010): `id` is the row of its foreign key column,
 * `aliasId` the row of its alias.
 */
export type StoredRelation = PlannedRelation & {
  readonly id: string;
  readonly aliasId: string | null;
};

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

/** Whether the column is unique on its own, so at most one record can point through it. */
export function isUniqueAlone(
  table: Pick<StoredTable, 'columns'>,
  columnName: string,
): boolean {
  const key = table.columns.find(
    (column) => column.name === columnName,
  )?.uniqueKey;
  return (
    key !== undefined &&
    key !== null &&
    table.columns.filter((column) => column.uniqueKey === key).length === 1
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
