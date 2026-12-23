import type {
  PlannedColumn,
  PlannedRelation,
  PlannedTable,
  TableSettings,
} from './table-definition.js';

/** One change to the registry rows. A physical change runs beside it, in the schema module. */
export type ChangesetOperation =
  | {
      readonly kind: 'createTable';
      readonly table: PlannedTable;
      readonly settings?: TableSettings;
    }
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
    }
  | { readonly kind: 'createRelation'; readonly relation: PlannedRelation }
  | {
      readonly kind: 'setRelationAlias';
      readonly manyTable: string;
      readonly manyColumn: string;
      readonly oneAlias: string | null;
    }
  | {
      readonly kind: 'setSoftDeleteColumn';
      readonly tableName: string;
      readonly columnName: string | null;
    }
  | {
      readonly kind: 'dropRelation';
      readonly manyTable: string;
      readonly manyColumn: string;
    };
