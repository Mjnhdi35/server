import type { RegisteredTable } from '../registry/table-definition.js';
import { addColumnDocument, createTableDocument } from './schema-document.js';

const customers: RegisteredTable = {
  name: 'customers',
  description: null,
  isSystem: false,
  version: 1,
  columns: [
    {
      name: 'id',
      type: 'bigint',
      isRequired: true,
      isUnique: false,
      isPrimaryKey: true,
      isAutoIncrement: true,
      position: 1,
    },
    {
      name: 'owner_id',
      type: 'bigint',
      isRequired: false,
      isUnique: false,
      isPrimaryKey: false,
      isAutoIncrement: false,
      position: 2,
      references: { table: 'accounts', column: 'id', onDelete: 'cascade' },
    },
  ],
};

describe('createTableDocument', () => {
  it('puts an auto-increment id first and keeps the requested columns in order', () => {
    const document = createTableDocument({
      name: 'orders',
      description: 'Orders',
      columns: [
        { name: 'total', type: 'integer', isRequired: true, isUnique: false },
      ],
    });

    expect(document).toEqual({
      format: 1,
      tables: [
        {
          name: 'orders',
          description: 'Orders',
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
            },
            {
              name: 'total',
              type: 'integer',
              isRequired: true,
              isUnique: false,
            },
          ],
        },
      ],
    });
  });
});

describe('addColumnDocument', () => {
  it('repeats the registered columns, with their keys and references, before the new column', () => {
    const document = addColumnDocument(customers, {
      name: 'note',
      type: 'text',
      isRequired: false,
      isUnique: false,
    });

    expect(document.tables[0]?.columns).toEqual([
      {
        name: 'id',
        type: 'bigint',
        isRequired: true,
        isUnique: false,
        isPrimaryKey: true,
        isAutoIncrement: true,
      },
      {
        name: 'owner_id',
        type: 'bigint',
        isRequired: false,
        isUnique: false,
        isPrimaryKey: false,
        isAutoIncrement: false,
        references: { table: 'accounts', column: 'id', onDelete: 'cascade' },
      },
      { name: 'note', type: 'text', isRequired: false, isUnique: false },
    ]);
  });
});
