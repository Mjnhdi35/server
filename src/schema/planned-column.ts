import {
  limitsFromDatabase,
  type DatabaseColumn,
} from '../registry/database-columns.js';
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
export function idColumn(
  tableName: string,
  keyType: KeyType,
  database: ReadonlyMap<string, DatabaseColumn>,
): PlannedColumn {
  const column = {
    name: ID,
    type: keyType,
    isRequired: true,
    uniqueKey: null,
    isPrimaryKey: true,
    isAutoIncrement: keyType === 'bigint',
    isHidden: false,
    isReadonly: false,
    position: 0,
    format: null,
    label: null,
  };
  return {
    ...column,
    limits: limitsFromDatabase(tableName, column, database.get(ID)),
  };
}

/** Plans a user column and checks it against the database column it describes (ADR-0011). */
export function planColumn(
  tableName: string,
  input: UserColumnInput,
  position: number,
  database: ReadonlyMap<string, DatabaseColumn>,
): PlannedColumn {
  const column = {
    name: input.name,
    type: input.type,
    isRequired: input.isRequired,
    uniqueKey: input.uniqueKey,
    isPrimaryKey: false,
    isAutoIncrement: false,
    isHidden: input.isHidden,
    isReadonly: input.isReadonly,
    position,
    format: input.format,
    label: input.label,
  };
  return {
    ...column,
    limits: limitsFromDatabase(tableName, column, database.get(input.name)),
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
