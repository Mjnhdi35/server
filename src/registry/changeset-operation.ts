import type { PlannedColumn, PlannedTable } from './table-definition.js';

/** One change to a physical table, and the same change to its registry rows. */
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
      /** MySQL drops a column only after the foreign key on it. */
      readonly foreignKey: string | null;
    };
