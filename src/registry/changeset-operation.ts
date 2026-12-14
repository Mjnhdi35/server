import type { PlannedColumn, PlannedTable } from './table-definition.js';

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
