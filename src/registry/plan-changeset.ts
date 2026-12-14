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
  | {
      readonly kind: 'addColumn';
      readonly tableName: string;
      readonly column: PlannedColumn;
    }
  | { readonly kind: 'bumpTableVersion'; readonly tableName: string };

export type ColumnAttribute = 'type' | 'isRequired' | 'isUnique' | 'position';

export type PlanError = {
  readonly kind: 'columnChanged';
  readonly tableName: string;
  readonly columnName: string;
  readonly attribute: ColumnAttribute;
  readonly registered: string | boolean | number;
  readonly requested: string | boolean | number;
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
  const operations: ChangesetOperation[] = [];
  const errors: PlanError[] = [];

  for (const documentTable of document.tables) {
    const table = toPlannedTable(documentTable);
    const registered = registeredByName.get(table.name);

    if (!registered) {
      operations.push(...createTableOperations(table));
      continue;
    }

    errors.push(...columnChangeErrors(registered, table));
    operations.push(...addColumnOperations(registered, table));
  }

  if (errors.length > 0) {
    return { status: 'rejected', errors };
  }
  return { status: 'planned', operations };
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

function createTableOperations(table: PlannedTable): ChangesetOperation[] {
  return [
    { kind: 'createTable', table },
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

function addColumnOperations(
  registered: RegisteredTable,
  requested: PlannedTable,
): ChangesetOperation[] {
  const registeredNames = new Set(
    registered.columns.map((column) => column.name),
  );
  const addedColumns = requested.columns.filter(
    (column) => !registeredNames.has(column.name),
  );

  if (addedColumns.length === 0) {
    return [];
  }

  return [
    ...addedColumns.flatMap((column): ChangesetOperation[] => [
      { kind: 'addColumn', tableName: requested.name, column },
      { kind: 'insertColumnRow', tableName: requested.name, column },
    ]),
    { kind: 'bumpTableVersion', tableName: requested.name },
  ];
}
