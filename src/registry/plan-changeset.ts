import type { BootstrapDocument } from './bootstrap-document.schema.js';
import type { LogicalColumnType } from './column-type.js';

export type PlannedColumn = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired: boolean;
  readonly isUnique: boolean;
  readonly isPrimaryKey: boolean;
  readonly isAutoIncrement: boolean;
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

export type RegisteredTable = PlannedTable & { readonly version: number };

export type ChangesetOperation =
  | { readonly kind: 'createTable'; readonly table: PlannedTable }
  | {
      readonly kind: 'addColumn';
      readonly tableName: string;
      readonly column: PlannedColumn;
    }
  | {
      readonly kind: 'insertTableRow';
      readonly name: string;
      readonly description: string | null;
      readonly isSystem: boolean;
      readonly version: number;
    }
  | {
      readonly kind: 'insertColumnRow';
      readonly tableName: string;
      readonly column: PlannedColumn;
    }
  | { readonly kind: 'bumpTableVersion'; readonly tableName: string };

export type ColumnAttribute = 'type' | 'isRequired' | 'isUnique' | 'position';

export type PlanError =
  | {
      readonly kind: 'columnChanged';
      readonly tableName: string;
      readonly columnName: string;
      readonly attribute: ColumnAttribute;
      readonly registered: string | boolean | number;
      readonly requested: string | boolean | number;
    }
  | { readonly kind: 'referenceCycle'; readonly tableNames: readonly string[] }
  | {
      readonly kind: 'unsupportedColumnAddition';
      readonly tableName: string;
      readonly columnName: string;
    };

export type PlanResult =
  | {
      readonly status: 'planned';
      readonly operations: readonly ChangesetOperation[];
    }
  | { readonly status: 'rejected'; readonly errors: readonly PlanError[] };

export function planChangeset(
  document: BootstrapDocument,
  registry: readonly RegisteredTable[],
): PlanResult {
  const registeredByName = new Map(
    registry.map((table) => [table.name, table]),
  );
  const plannedTables = document.tables.map(toPlannedTable);
  const newTables = plannedTables.filter(
    (table) => !registeredByName.has(table.name),
  );
  const existingTables = plannedTables.flatMap((table) => {
    const registered = registeredByName.get(table.name);
    return registered ? [{ registered, requested: table }] : [];
  });

  const errors: PlanError[] = existingTables.flatMap(
    ({ registered, requested }) => columnChangeErrors(registered, requested),
  );
  for (const { registered, requested } of existingTables) {
    for (const column of addedColumnsOf(registered, requested)) {
      if (column.isPrimaryKey || column.isAutoIncrement || column.references) {
        errors.push({
          kind: 'unsupportedColumnAddition',
          tableName: requested.name,
          columnName: column.name,
        });
      }
    }
  }
  const ordering = orderByReferences(newTables);
  if (ordering.status === 'cycle') {
    errors.push({ kind: 'referenceCycle', tableNames: ordering.tableNames });
  }
  if (errors.length > 0 || ordering.status === 'cycle') {
    return { status: 'rejected', errors };
  }

  const addedColumns = existingTables.map(({ registered, requested }) => ({
    tableName: requested.name,
    columns: addedColumnsOf(registered, requested),
  }));

  return {
    status: 'planned',
    operations: [
      ...ordering.tables.map((table): ChangesetOperation => ({
        kind: 'createTable',
        table,
      })),
      ...addedColumns.flatMap(({ tableName, columns }) =>
        columns.map((column): ChangesetOperation => ({
          kind: 'addColumn',
          tableName,
          column,
        })),
      ),
      ...ordering.tables.flatMap(registryOperationsForNewTable),
      ...addedColumns.flatMap(({ tableName, columns }) =>
        columns.length === 0
          ? []
          : [
              ...columns.map((column): ChangesetOperation => ({
                kind: 'insertColumnRow',
                tableName,
                column,
              })),
              { kind: 'bumpTableVersion', tableName } as const,
            ],
      ),
    ],
  };
}

function toPlannedTable(
  table: BootstrapDocument['tables'][number],
): PlannedTable {
  return {
    name: table.name,
    description: table.description,
    isSystem: table.isSystem,
    uniqueConstraints: table.uniqueConstraints,
    columns: table.columns.map((column, position) => ({ ...column, position })),
  };
}

function registryOperationsForNewTable(
  table: PlannedTable,
): ChangesetOperation[] {
  return [
    {
      kind: 'insertTableRow',
      name: table.name,
      description: table.description,
      isSystem: table.isSystem,
      version: 1,
    },
    ...table.columns.map((column): ChangesetOperation => ({
      kind: 'insertColumnRow',
      tableName: table.name,
      column,
    })),
  ];
}

function columnChangeErrors(
  registered: RegisteredTable,
  requested: PlannedTable,
): PlanError[] {
  const registeredByName = new Map(
    registered.columns.map((column) => [column.name, column]),
  );
  const errors: PlanError[] = [];

  for (const column of requested.columns) {
    const existing = registeredByName.get(column.name);
    if (!existing) continue;

    const attributes: ColumnAttribute[] = [
      'type',
      'isRequired',
      'isUnique',
      'position',
    ];
    for (const attribute of attributes) {
      if (existing[attribute] !== column[attribute]) {
        errors.push({
          kind: 'columnChanged',
          tableName: requested.name,
          columnName: column.name,
          attribute,
          registered: existing[attribute],
          requested: column[attribute],
        });
      }
    }
  }

  return errors;
}

function addedColumnsOf(
  registered: RegisteredTable,
  requested: PlannedTable,
): PlannedColumn[] {
  const registeredNames = new Set(
    registered.columns.map((column) => column.name),
  );
  return requested.columns.filter(
    (column) => !registeredNames.has(column.name),
  );
}

type Ordering =
  | { readonly status: 'ordered'; readonly tables: readonly PlannedTable[] }
  | { readonly status: 'cycle'; readonly tableNames: readonly string[] };

function orderByReferences(tables: readonly PlannedTable[]): Ordering {
  const newNames = new Set(tables.map((table) => table.name));
  const ordered: PlannedTable[] = [];
  const placed = new Set<string>();
  let remaining = [...tables];

  while (remaining.length > 0) {
    const ready = remaining.filter((table) =>
      referencedTableNames(table).every(
        (name) =>
          name === table.name || !newNames.has(name) || placed.has(name),
      ),
    );
    if (ready.length === 0) {
      return {
        status: 'cycle',
        tableNames: remaining.map((table) => table.name),
      };
    }
    for (const table of ready) {
      ordered.push(table);
      placed.add(table.name);
    }
    remaining = remaining.filter((table) => !placed.has(table.name));
  }

  return { status: 'ordered', tables: ordered };
}

function referencedTableNames(table: PlannedTable): string[] {
  return table.columns.flatMap((column) =>
    column.references ? [column.references.table] : [],
  );
}
