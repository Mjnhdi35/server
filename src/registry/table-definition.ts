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

/** A row of table_registry. `name` is also the name of the physical table. */
export type StoredTable = RegisteredTable & { readonly id: string };
