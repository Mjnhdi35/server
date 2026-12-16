import {
  keyColumnOf,
  type PlannedColumn,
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

export function planColumn(
  input: UserColumnInput,
  position: number,
): PlannedColumn {
  return {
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
