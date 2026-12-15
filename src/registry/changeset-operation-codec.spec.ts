import type { ChangesetOperation } from './changeset-operation.js';
import {
  decodeOperations,
  encodeOperations,
} from './changeset-operation-codec.js';

const idColumn = {
  name: 'id',
  type: 'bigint' as const,
  isRequired: true,
  isUnique: false,
  isPrimaryKey: true,
  isAutoIncrement: true,
  position: 1,
};

const operations: ChangesetOperation[] = [
  {
    kind: 'createTable',
    table: {
      name: 'orders',
      description: 'Orders',
      isSystem: false,
      columns: [idColumn],
    },
  },
  {
    kind: 'addColumn',
    tableName: 'orders',
    column: {
      name: 'customer_id',
      type: 'bigint',
      isRequired: true,
      isUnique: false,
      isPrimaryKey: false,
      isAutoIncrement: false,
      position: 2,
      references: { table: 'customers', column: 'id', onDelete: 'cascade' },
    },
  },
  { kind: 'renameTable', tableName: 'orders', newName: 'sales' },
  {
    kind: 'renameColumn',
    tableName: 'sales',
    columnName: 'customer_id',
    newName: 'buyer_id',
  },
  {
    kind: 'dropColumn',
    tableName: 'sales',
    columnName: 'buyer_id',
    foreignKey: 'fk_1',
  },
  { kind: 'dropTable', tableName: 'sales' },
];

describe('changeset operation codec', () => {
  it('decodes what it encoded, for every operation kind', () => {
    expect(decodeOperations(encodeOperations(operations))).toEqual(operations);
  });

  it('rejects text that is not JSON', () => {
    expect(() => decodeOperations('[{')).toThrow();
  });

  it('rejects an operation kind that does not exist', () => {
    const text = JSON.stringify([{ kind: 'truncate', tableName: 'orders' }]);

    expect(() => decodeOperations(text)).toThrow();
  });

  it('rejects a column type outside the logical types', () => {
    const text = JSON.stringify([
      {
        kind: 'addColumn',
        tableName: 'orders',
        column: { ...idColumn, type: 'float' },
      },
    ]);

    expect(() => decodeOperations(text)).toThrow();
  });
});
