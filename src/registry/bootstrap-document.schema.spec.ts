import { bootstrapDocumentSchema } from './bootstrap-document.schema.js';

const validDocument = {
  format: 1,
  tables: [
    {
      name: 'table_registry',
      isSystem: true,
      columns: [{ name: 'name', type: 'string' }],
    },
    {
      name: 'customers',
      description: 'Customers of the CRM',
      columns: [
        { name: 'email', type: 'string', isRequired: true, isUnique: true },
        { name: 'age', type: 'integer' },
      ],
    },
  ],
};

function issueMessages(input: unknown): string[] {
  const result = bootstrapDocumentSchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.message);
}

describe('bootstrapDocumentSchema', () => {
  it('accepts a valid document and fills the optional flags with defaults', () => {
    const result = bootstrapDocumentSchema.safeParse(validDocument);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.tables[1]).toMatchObject({
      description: 'Customers of the CRM',
      isSystem: false,
    });
    expect(result.data.tables[1]?.columns[1]).toMatchObject({
      isRequired: false,
      isUnique: false,
    });
  });

  it('rejects a document without format', () => {
    const { format: _format, ...withoutFormat } = validDocument;

    expect(bootstrapDocumentSchema.safeParse(withoutFormat).success).toBe(
      false,
    );
  });

  it('rejects a format version other than 1', () => {
    expect(
      bootstrapDocumentSchema.safeParse({ ...validDocument, format: 2 })
        .success,
    ).toBe(false);
  });

  it('rejects a column without a name', () => {
    const document = {
      format: 1,
      tables: [{ name: 'customers', columns: [{ type: 'string' }] }],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('rejects a table without columns', () => {
    const document = {
      format: 1,
      tables: [{ name: 'customers', columns: [] }],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('rejects an unknown key so that a typo cannot be ignored', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [{ name: 'email', type: 'string', required: true }],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('rejects two tables with the same name', () => {
    const document = {
      format: 1,
      tables: [
        { name: 'customers', columns: [{ name: 'email', type: 'string' }] },
        { name: 'customers', columns: [{ name: 'phone', type: 'string' }] },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Table names must be unique: customers',
    );
  });

  it('rejects two columns with the same name in one table', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            { name: 'email', type: 'string' },
            { name: 'email', type: 'integer' },
          ],
        },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Column names must be unique in table customers: email',
    );
  });

  it('rejects a user table that uses a system table name', () => {
    const document = {
      format: 1,
      tables: [
        { name: 'changeset_log', columns: [{ name: 'id', type: 'integer' }] },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Table name changeset_log is reserved for a system table',
    );
  });

  it('rejects a column type that is not one of the logical types', () => {
    const document = {
      format: 1,
      tables: [
        { name: 'customers', columns: [{ name: 'email', type: 'varchar' }] },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('rejects a table name that is not a lowercase snake_case identifier', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'Customer Table',
          columns: [{ name: 'email', type: 'string' }],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('accepts a bigint column', () => {
    const document = {
      format: 1,
      tables: [
        { name: 'orders', columns: [{ name: 'total', type: 'bigint' }] },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(true);
  });

  it('accepts a primary key with auto increment on a bigint column', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
              isHidden: false,
              isReadonly: false,
            },
          ],
        },
      ],
    };

    const result = bootstrapDocumentSchema.safeParse(document);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.tables[0]?.columns[0]).toMatchObject({
      isPrimaryKey: true,
      isAutoIncrement: true,
      isHidden: false,
      isReadonly: false,
    });
  });

  it('rejects auto increment on a string column', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [{ name: 'code', type: 'string', isAutoIncrement: true }],
        },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Auto increment is allowed only on integer or bigint columns: code',
    );
  });

  it('rejects a table with more than one primary key column', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            { name: 'id', type: 'bigint', isPrimaryKey: true },
            { name: 'code', type: 'string', isPrimaryKey: true },
          ],
        },
      ],
    };

    expect(issueMessages(document)).toContain(
      'A table can have at most one primary key column: customers',
    );
  });

  it('accepts a reference to a primary key column of another table in the document', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'table_registry',
          isSystem: true,
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
              isHidden: false,
              isReadonly: false,
            },
          ],
        },
        {
          name: 'column_registry',
          isSystem: true,
          columns: [
            {
              name: 'table_id',
              type: 'bigint',
              isRequired: true,
              references: {
                table: 'table_registry',
                column: 'id',
                onDelete: 'cascade',
              },
            },
          ],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(true);
  });

  it('rejects a reference to a table that is not in the document', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'column_registry',
          isSystem: true,
          columns: [
            {
              name: 'table_id',
              type: 'bigint',
              references: {
                table: 'table_registry',
                column: 'id',
                onDelete: 'cascade',
              },
            },
          ],
        },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Reference from column_registry.table_id points to a missing column: table_registry.id',
    );
  });

  it('rejects a reference with an onDelete rule other than cascade', () => {
    const document = {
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
                onDelete: 'restrict',
              },
            },
          ],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('rejects a unique constraint that names a column the table does not have', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [{ name: 'email', type: 'string' }],
          uniqueConstraints: [['email', 'phone']],
        },
      ],
    };

    expect(issueMessages(document)).toContain(
      'Unique constraint on customers refers to a missing column: phone',
    );
  });

  it('treats a primary key column as required', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'customers',
          columns: [
            {
              name: 'id',
              type: 'bigint',
              isPrimaryKey: true,
              isAutoIncrement: true,
              isHidden: false,
              isReadonly: false,
            },
          ],
        },
      ],
    };

    const result = bootstrapDocumentSchema.safeParse(document);

    expect(
      result.success && result.data.tables[0]?.columns[0]?.isRequired,
    ).toBe(true);
  });

  it('rejects a table name longer than 64 characters', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: `a${'b'.repeat(64)}`,
          columns: [{ name: 'email', type: 'string' }],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });
});

describe('text columns', () => {
  it('refuses a text column as a unique or primary key', () => {
    const document = {
      format: 1,
      tables: [
        {
          name: 'notes',
          columns: [{ name: 'body', type: 'text', isUnique: true }],
        },
      ],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('accepts a text column that is neither unique nor a key', () => {
    const document = {
      format: 1,
      tables: [{ name: 'notes', columns: [{ name: 'body', type: 'text' }] }],
    };

    expect(bootstrapDocumentSchema.safeParse(document).success).toBe(true);
  });
});
