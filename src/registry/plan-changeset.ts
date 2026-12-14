import type { BootstrapDocument } from './bootstrap-document.schema.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { orderByReferences } from './reference-order.js';
import type {
  PlannedColumn,
  PlannedTable,
  RegisteredTable,
} from './table-definition.js';

export type ColumnAttribute =
  | 'type'
  | 'isRequired'
  | 'isUnique'
  | 'isPrimaryKey'
  | 'isAutoIncrement'
  | 'reference'
  | 'position';

type ComparableValue = string | boolean | number | null;

export type PlanError =
  | {
      readonly kind: 'columnChanged';
      readonly tableName: string;
      readonly columnName: string;
      readonly attribute: ColumnAttribute;
      readonly registered: ComparableValue;
      readonly requested: ComparableValue;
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

    const registeredValues = comparableValues(existing);
    const requestedValues = comparableValues(column);
    for (const attribute of COLUMN_ATTRIBUTES) {
      if (registeredValues[attribute] !== requestedValues[attribute]) {
        errors.push({
          kind: 'columnChanged',
          tableName: requested.name,
          columnName: column.name,
          attribute,
          registered: registeredValues[attribute],
          requested: requestedValues[attribute],
        });
      }
    }
  }

  return errors;
}

const COLUMN_ATTRIBUTES: readonly ColumnAttribute[] = [
  'type',
  'isRequired',
  'isUnique',
  'isPrimaryKey',
  'isAutoIncrement',
  'reference',
  'position',
];

function comparableValues(
  column: PlannedColumn,
): Record<ColumnAttribute, ComparableValue> {
  return {
    type: column.type,
    isRequired: column.isRequired,
    isUnique: column.isUnique,
    isPrimaryKey: column.isPrimaryKey,
    isAutoIncrement: column.isAutoIncrement,
    reference: column.references
      ? `${column.references.table}.${column.references.column}`
      : null,
    position: column.position,
  };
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
