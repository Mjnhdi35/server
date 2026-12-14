import { bootstrapDocumentSchema } from './bootstrap-document.schema.js';
import type { ChangesetOperation } from './changeset-operation.js';
import { planChangeset } from './plan-changeset.js';

const DDL_KINDS: readonly ChangesetOperation['kind'][] = [
  'createTable',
  'addColumn',
];

function kindsOf(
  operations: readonly ChangesetOperation[],
): ChangesetOperation['kind'][] {
  return operations.map((operation) => operation.kind);
}

describe('planChangeset ordering', () => {
  it('creates a referenced table before the table that references it', () => {
    const document = bootstrapDocumentSchema.parse({
      format: 1,
      tables: [
        {
          name: 'orders',
          columns: [
            {
              name: 'customer_id',
              type: 'bigint',
              references: {
                table: 'customers',
                column: 'id',
                onDelete: 'cascade',
              },
            },
          ],
        },
        {
          name: 'customers',
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
            },
          ],
        },
      ],
    });

    const result = planChangeset(document, []);

    expect(result.status).toBe('planned');
    if (result.status !== 'planned') return;
    const createdNames = result.operations.flatMap((operation) =>
      operation.kind === 'createTable' ? [operation.table.name] : [],
    );
    expect(createdNames).toEqual(['customers', 'orders']);
  });

  it('places every table and column change before every registry row', () => {
    const document = bootstrapDocumentSchema.parse({
      format: 1,
      tables: [
        { name: 'customers', columns: [{ name: 'email', type: 'string' }] },
        { name: 'orders', columns: [{ name: 'total', type: 'bigint' }] },
      ],
    });

    const result = planChangeset(document, []);

    expect(result.status).toBe('planned');
    if (result.status !== 'planned') return;
    const kinds = kindsOf(result.operations);
    const lastDdl = Math.max(
      ...kinds.map((kind, index) => (DDL_KINDS.includes(kind) ? index : -1)),
    );
    const firstRegistry = kinds.findIndex((kind) => !DDL_KINDS.includes(kind));
    expect(lastDdl).toBeLessThan(firstRegistry);
  });

  it('rejects tables whose references form a cycle', () => {
    const document = bootstrapDocumentSchema.parse({
      format: 1,
      tables: [
        {
          name: 'a_table',
          columns: [
            {
              name: 'b_id',
              type: 'bigint',
              references: {
                table: 'b_table',
                column: 'id',
                onDelete: 'cascade',
              },
            },
          ],
        },
        {
          name: 'b_table',
          columns: [
            { name: 'id', type: 'bigint', isPrimaryKey: true },
            {
              name: 'a_id',
              type: 'bigint',
              references: {
                table: 'a_table',
                column: 'b_id',
                onDelete: 'cascade',
              },
            },
          ],
        },
      ],
    });

    const result = planChangeset(document, []);

    expect(result).toEqual({
      status: 'rejected',
      errors: [{ kind: 'referenceCycle', tableNames: ['a_table', 'b_table'] }],
    });
  });

  it('rejects a primary key, auto increment or reference added to an existing table', () => {
    const registered = {
      name: 'customers',
      description: null,
      isSystem: false,
      version: 1,
      columns: [
        {
          name: 'email',
          type: 'string' as const,
          isRequired: true,
          isUnique: true,
          isPrimaryKey: false,
          isAutoIncrement: false,
          position: 0,
        },
      ],
    };
    const document = bootstrapDocumentSchema.parse({
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            { name: 'email', type: 'string', isRequired: true, isUnique: true },
            { name: 'legacy_id', type: 'bigint', isAutoIncrement: true },
          ],
        },
      ],
    });

    expect(planChangeset(document, [registered])).toEqual({
      status: 'rejected',
      errors: [
        {
          kind: 'unsupportedColumnAddition',
          tableName: 'customers',
          columnName: 'legacy_id',
        },
      ],
    });
  });
});
