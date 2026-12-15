import { BusinessError } from '../common/errors/business-error.js';
import { assertUserTable, requireTable } from '../registry/schema-store.js';
import type {
  PlannedColumn,
  SchemaOverview,
} from '../registry/table-definition.js';
import type { UserColumnInput } from './schema.input.js';

export const ID_COLUMN: PlannedColumn = {
  name: 'id',
  type: 'bigint',
  isRequired: true,
  isUnique: false,
  isPrimaryKey: true,
  isAutoIncrement: true,
  position: 0,
};

export function planColumn(
  schema: SchemaOverview,
  tableName: string,
  input: UserColumnInput,
  position: number,
): PlannedColumn {
  const column: PlannedColumn = {
    name: input.name,
    type: input.type,
    isRequired: input.isRequired,
    isUnique: input.isUnique,
    isPrimaryKey: false,
    isAutoIncrement: false,
    position,
  };
  if (input.referenceTable === null) {
    return column;
  }
  if (input.referenceTable !== tableName) {
    assertUserTable(requireTable(schema, input.referenceTable));
  }
  return {
    ...column,
    references: {
      table: input.referenceTable,
      column: ID_COLUMN.name,
      onDelete: 'cascade',
    },
  };
}

/** Dropping data is permanent, so the caller repeats the name of what they drop. */
export function assertConfirmed(
  name: string,
  confirm: string | undefined,
): void {
  if (confirm !== name) {
    throw new BusinessError(
      'CONFIRMATION_REQUIRED',
      `This deletes stored records. Repeat the request with ?confirm=${name}`,
      409,
    );
  }
}
