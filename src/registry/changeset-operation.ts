import type { PlannedColumn, PlannedTable } from './table-definition.js';

/** One change to the registry rows. The physical table is changed by a migration, not here. */
export type ChangesetOperation =
  | { readonly kind: 'createTable'; readonly table: PlannedTable }
  | {
      readonly kind: 'renameTable';
      readonly tableName: string;
      readonly newName: string;
    }
  | { readonly kind: 'dropTable'; readonly tableName: string }
  | {
      readonly kind: 'addColumn';
      readonly tableName: string;
      readonly column: PlannedColumn;
    }
  | {
      readonly kind: 'renameColumn';
      readonly tableName: string;
      readonly columnName: string;
      readonly newName: string;
    }
  | {
      readonly kind: 'dropColumn';
      readonly tableName: string;
      readonly columnName: string;
    };
