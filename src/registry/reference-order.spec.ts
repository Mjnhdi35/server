import { orderByReferences } from './reference-order.js';
import type { PlannedTable } from './table-definition.js';

function table(name: string, references: string[] = []): PlannedTable {
  return {
    name,
    description: null,
    isSystem: false,
    columns: references.map((referenced, position) => ({
      name: `${referenced}_id`,
      type: 'bigint',
      isRequired: true,
      isUnique: false,
      isPrimaryKey: false,
      isAutoIncrement: false,
      position,
      references: { table: referenced, column: 'id', onDelete: 'cascade' },
    })),
  };
}

describe('orderByReferences', () => {
  it('puts a referenced table before the table that references it', () => {
    const result = orderByReferences([
      table('orders', ['customers']),
      table('customers'),
    ]);

    expect(result).toEqual({
      status: 'ordered',
      tables: [table('customers'), table('orders', ['customers'])],
    });
  });

  it('reports the tables that remain when references form a cycle', () => {
    const result = orderByReferences([
      table('a', ['b']),
      table('b', ['a']),
      table('c'),
    ]);

    expect(result).toEqual({ status: 'cycle', tableNames: ['a', 'b'] });
  });
});
