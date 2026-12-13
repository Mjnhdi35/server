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
