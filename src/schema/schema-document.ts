import type { LogicalColumnType } from '../registry/column-type.js';
import type {
  PlannedColumn,
  RegisteredTable,
} from '../registry/table-definition.js';
import type { CreateTableInput, UserColumnInput } from './schema.input.js';

export type ColumnDocumentInput = {
  readonly name: string;
  readonly type: LogicalColumnType;
  readonly isRequired?: boolean;
  readonly isUnique?: boolean;
  readonly isPrimaryKey?: boolean;
  readonly isAutoIncrement?: boolean;
  readonly references?: PlannedColumn['references'];
};

export type TableDocumentInput = {
  readonly name: string;
  readonly description: string | null;
  readonly columns: readonly ColumnDocumentInput[];
};

export type DocumentInput = {
  readonly format: 1;
  readonly tables: readonly TableDocumentInput[];
};

const ID_COLUMN: ColumnDocumentInput = {
  name: 'id',
  type: 'bigint',
  isPrimaryKey: true,
  isAutoIncrement: true,
};

export function createTableDocument(input: CreateTableInput): DocumentInput {
  return {
    format: 1,
    tables: [
      {
        name: input.name,
        description: input.description,
        columns: [ID_COLUMN, ...input.columns],
      },
    ],
  };
}

export function addColumnDocument(
  table: RegisteredTable,
  column: UserColumnInput,
): DocumentInput {
  return {
    format: 1,
    tables: [
      {
        name: table.name,
        description: table.description,
        columns: [...table.columns.map(toDocumentColumn), column],
      },
    ],
  };
}

function toDocumentColumn(column: PlannedColumn): ColumnDocumentInput {
  return {
    name: column.name,
    type: column.type,
    isRequired: column.isRequired,
    isUnique: column.isUnique,
    isPrimaryKey: column.isPrimaryKey,
    isAutoIncrement: column.isAutoIncrement,
    ...(column.references === undefined
      ? {}
      : { references: column.references }),
  };
}
