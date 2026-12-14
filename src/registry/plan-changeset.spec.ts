import { bootstrapDocumentSchema } from './bootstrap-document.schema.js';
import { planChangeset } from './plan-changeset.js';
import type { RegisteredTable } from './table-definition.js';

function documentFrom(input: unknown) {
  return bootstrapDocumentSchema.parse(input);
}

const customersInRegistry: RegisteredTable = {
  name: 'customers',
  description: null,
  isSystem: false,
  version: 1,
  columns: [
    {
      name: 'email',
      type: 'string',
      isRequired: true,
      isUnique: true,
      position: 0,
      isPrimaryKey: false,
      isAutoIncrement: false,
    },
    {
      name: 'age',
      type: 'integer',
      isRequired: false,
      isUnique: false,
      position: 1,
      isPrimaryKey: false,
      isAutoIncrement: false,
    },
  ],
};

const customersInDocument = {
  format: 1,
  tables: [
    {
      name: 'customers',
      columns: [
        { name: 'email', type: 'string', isRequired: true, isUnique: true },
        { name: 'age', type: 'integer' },
      ],
    },
  ],
};

describe('planChangeset', () => {
  it('plans a create, a table row and a column row for each table when the registry is empty', () => {
    const result = planChangeset(documentFrom(customersInDocument), []);

    expect(result).toEqual({
      status: 'planned',
      operations: [
        {
          kind: 'createTable',
          table: {
            name: 'customers',
            description: null,
            isSystem: false,
            columns: [
              {
                name: 'email',
                type: 'string',
                isRequired: true,
                isUnique: true,
                position: 0,
                isPrimaryKey: false,
                isAutoIncrement: false,
              },
              {
                name: 'age',
                type: 'integer',
                isRequired: false,
                isUnique: false,
                position: 1,
                isPrimaryKey: false,
                isAutoIncrement: false,
              },
            ],
          },
        },
        {
          kind: 'insertTableRow',
          name: 'customers',
          description: null,
          isSystem: false,
          version: 1,
        },
        {
          kind: 'insertColumnRow',
          tableName: 'customers',
          column: {
            name: 'email',
            type: 'string',
            isRequired: true,
            isUnique: true,
            position: 0,
            isPrimaryKey: false,
            isAutoIncrement: false,
          },
        },
        {
          kind: 'insertColumnRow',
          tableName: 'customers',
          column: {
            name: 'age',
            type: 'integer',
            isRequired: false,
            isUnique: false,
            position: 1,
            isPrimaryKey: false,
            isAutoIncrement: false,
          },
        },
      ],
    });
  });

  it('returns no operations when the registry already matches the document', () => {
    const result = planChangeset(documentFrom(customersInDocument), [
      customersInRegistry,
    ]);

    expect(result).toEqual({ status: 'planned', operations: [] });
  });

  it('plans an added column and a version bump for a column that is new in an existing table', () => {
    const document = documentFrom({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            { name: 'email', type: 'string', isRequired: true, isUnique: true },
            { name: 'age', type: 'integer' },
            { name: 'active', type: 'boolean' },
          ],
        },
      ],
    });

    const result = planChangeset(document, [customersInRegistry]);

    expect(result).toEqual({
      status: 'planned',
      operations: [
        {
          kind: 'addColumn',
          tableName: 'customers',
          column: {
            name: 'active',
            type: 'boolean',
            isRequired: false,
            isUnique: false,
            position: 2,
            isPrimaryKey: false,
            isAutoIncrement: false,
          },
        },
        {
          kind: 'insertColumnRow',
          tableName: 'customers',
          column: {
            name: 'active',
            type: 'boolean',
            isRequired: false,
            isUnique: false,
            position: 2,
            isPrimaryKey: false,
            isAutoIncrement: false,
          },
        },
        { kind: 'bumpTableVersion', tableName: 'customers' },
      ],
    });
  });

  it('rejects a change to the type of an existing column', () => {
    const document = documentFrom({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            { name: 'email', type: 'string', isRequired: true, isUnique: true },
            { name: 'age', type: 'string' },
          ],
        },
      ],
    });

    const result = planChangeset(document, [customersInRegistry]);

    expect(result).toEqual({
      status: 'rejected',
      errors: [
        {
          kind: 'columnChanged',
          tableName: 'customers',
          columnName: 'age',
          attribute: 'type',
          registered: 'integer',
          requested: 'string',
        },
      ],
    });
  });

  it('rejects a change to the required flag of an existing column', () => {
    const document = documentFrom({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            {
              name: 'email',
              type: 'string',
              isRequired: false,
              isUnique: true,
            },
            { name: 'age', type: 'integer' },
          ],
        },
      ],
    });

    const result = planChangeset(document, [customersInRegistry]);

    expect(result.status).toBe('rejected');
    expect(result).toMatchObject({
      errors: [
        {
          columnName: 'email',
          attribute: 'isRequired',
          registered: true,
          requested: false,
        },
      ],
    });
  });

  it('does not plan a drop for a system table that is missing from the document', () => {
    const changesetLog: RegisteredTable = {
      name: 'changeset_log',
      description: null,
      isSystem: true,
      version: 1,
      columns: [
        {
          name: 'id',
          type: 'integer',
          isRequired: true,
          isUnique: true,
          position: 0,
          isPrimaryKey: false,
          isAutoIncrement: false,
        },
      ],
    };

    const result = planChangeset(documentFrom(customersInDocument), [
      changesetLog,
      customersInRegistry,
    ]);

    expect(result).toEqual({ status: 'planned', operations: [] });
  });

  it('rejects a change to the primary key flag of an existing column', () => {
    const document = documentFrom({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            {
              name: 'email',
              type: 'string',
              isRequired: true,
              isUnique: true,
              isPrimaryKey: true,
            },
            { name: 'age', type: 'integer' },
          ],
        },
      ],
    });

    expect(planChangeset(document, [customersInRegistry])).toMatchObject({
      status: 'rejected',
      errors: [
        {
          columnName: 'email',
          attribute: 'isPrimaryKey',
          registered: false,
          requested: true,
        },
      ],
    });
  });

  it('rejects a change to the reference of an existing column', () => {
    const registered: RegisteredTable = {
      ...customersInRegistry,
      columns: [
        ...customersInRegistry.columns,
        {
          name: 'owner_id',
          type: 'bigint',
          isRequired: false,
          isUnique: false,
          isPrimaryKey: false,
          isAutoIncrement: false,
          position: 2,
          references: { table: 'users', column: 'id', onDelete: 'cascade' },
        },
      ],
    };
    const document = documentFrom({
      format: 1,
      tables: [
        {
          name: 'accounts',
          columns: [{ name: 'id', type: 'bigint', isPrimaryKey: true }],
        },
        {
          name: 'customers',
          columns: [
            { name: 'email', type: 'string', isRequired: true, isUnique: true },
            { name: 'age', type: 'integer' },
            {
              name: 'owner_id',
              type: 'bigint',
              references: {
                table: 'accounts',
                column: 'id',
                onDelete: 'cascade',
              },
            },
          ],
        },
      ],
    });

    expect(planChangeset(document, [registered])).toMatchObject({
      status: 'rejected',
      errors: [
        {
          columnName: 'owner_id',
          attribute: 'reference',
          registered: 'users.id',
          requested: 'accounts.id',
        },
      ],
    });
  });
});
