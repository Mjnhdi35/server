import { BusinessError } from '../common/errors/business-error.js';
import { assertUserTable, requireTable } from '../registry/schema-store.js';
import {
  keyColumnOf,
  type PlannedColumn,
  type SchemaOverview,
  type StoredTable,
} from '../registry/table-definition.js';
import {
  KEY_TYPES,
  type KeyType,
  type UserColumnInput,
} from './schema.input.js';

const ID = 'id';

/** The primary key of a table registered through the API. */
export function idColumn(keyType: KeyType): PlannedColumn {
  return {
    name: ID,
    type: keyType,
    isRequired: true,
    isUnique: false,
    isPrimaryKey: true,
    isAutoIncrement: keyType === 'bigint',
    isHidden: false,
    isReadonly: false,
    position: 0,
  };
}

/**
 * `ownKeyType` is the key type of the table the column belongs to, for a column that references
 * its own table before the table is registered.
 */
export function planColumn(
  schema: SchemaOverview,
  tableName: string,
  ownKeyType: KeyType,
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
    isHidden: input.isHidden,
    isReadonly: input.isReadonly,
    position,
  };
  if (input.referenceTable === null) {
    return column;
  }
  const keyType =
    input.referenceTable === tableName
      ? ownKeyType
      : referencedKeyType(schema, input.referenceTable);
  if (input.type !== keyType) {
    throw new BusinessError(
      'INVALID_RECORD',
      `column_type: a reference to ${input.referenceTable} must be a ${keyType} column`,
    );
  }
  return {
    ...column,
    references: {
      table: input.referenceTable,
      column: ID,
      onDelete: 'cascade',
    },
  };
}

function referencedKeyType(schema: SchemaOverview, tableName: string): KeyType {
  const table = requireTable(schema, tableName);
  assertUserTable(table);
  return keyTypeOf(table);
}

export function keyTypeOf(
  table: Pick<StoredTable, 'name' | 'columns'>,
): KeyType {
  const { type } = keyColumnOf(table);
  const keyType = KEY_TYPES.find((candidate) => candidate === type);
  if (keyType === undefined) {
    throw new Error(`${table.name} has a ${type} key`);
  }
  return keyType;
}
