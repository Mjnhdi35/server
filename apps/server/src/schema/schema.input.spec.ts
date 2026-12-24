import {
  createAliasInputSchema,
  createColumnInputSchema,
  createTableInputSchema,
  updateFieldInputSchema,
} from './schema.input.js';

describe('createTableInputSchema', () => {
  it.each([
    ['a name that is not snake_case', { name: 'Books' }],
    [
      'a column named id, which every table has',
      { name: 'books', columns: [{ name: 'id', column_type: 'string' }] },
    ],
    [
      'the same column twice',
      {
        name: 'books',
        columns: [
          { name: 'title', column_type: 'string' },
          { name: 'title', column_type: 'text' },
        ],
      },
    ],
    [
      'a unique text column',
      {
        name: 'books',
        columns: [{ name: 'body', column_type: 'text', is_unique: true }],
      },
    ],
    [
      'a hidden column that is required, which no client could set',
      {
        name: 'books',
        columns: [
          {
            name: 'secret',
            column_type: 'string',
            is_required: true,
            is_hidden: true,
          },
        ],
      },
    ],
    [
      'an enum value with a quote, which Knex would not escape',
      {
        name: 'books',
        columns: [
          { name: 'state', column_type: 'enum', enum_values: ["a') --"] },
        ],
      },
    ],
    [
      'an enum column without values',
      { name: 'books', columns: [{ name: 'state', column_type: 'enum' }] },
    ],
    [
      'a max_length on a column that is not a string',
      {
        name: 'books',
        columns: [{ name: 'pages', column_type: 'integer', max_length: 5 }],
      },
    ],
    [
      'a key type other than bigint or uuid',
      { name: 'books', key_type: 'string' },
    ],
  ])('rejects %s', (_, input) => {
    expect(createTableInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('createColumnInputSchema', () => {
  it('rejects reference_table, because a relation_registry row describes a reference', () => {
    expect(
      createColumnInputSchema.safeParse({
        table_id: 5,
        name: 'author_id',
        column_type: 'bigint',
        reference_table: 'authors',
      }).success,
    ).toBe(false);
  });

  it('reads a row of column_registry as a column', () => {
    expect(
      createColumnInputSchema.parse({
        table_id: 5,
        name: 'author_id',
        column_type: 'bigint',
      }),
    ).toEqual({
      tableId: '5',
      column: {
        name: 'author_id',
        type: 'bigint',
        isRequired: false,
        uniqueKey: null,
        isHidden: false,
        isReadonly: false,
        format: null,
        label: null,
      },
    });
  });

  it('rejects a format on a column that is not a string', () => {
    expect(
      createColumnInputSchema.safeParse({
        table_id: 5,
        name: 'pages',
        column_type: 'integer',
        format: 'email',
      }).success,
    ).toBe(false);
  });

  it('rejects a limit that the database decides, such as max_length', () => {
    expect(
      createColumnInputSchema.safeParse({
        table_id: 5,
        name: 'sku',
        column_type: 'string',
        max_length: 10,
      }).success,
    ).toBe(false);
  });

  it('rejects a unique key on a text column', () => {
    expect(
      createColumnInputSchema.safeParse({
        table_id: 5,
        name: 'body',
        column_type: 'text',
        unique_key: 'body',
      }).success,
    ).toBe(false);
  });
});

describe('createAliasInputSchema', () => {
  it('reads an alias row with the foreign key column it reads', () => {
    expect(
      createAliasInputSchema.parse({
        table_id: 2,
        name: 'books',
        kind: 'alias',
        inverse_of_column_id: '41',
      }),
    ).toEqual({ tableId: '2', name: 'books', inverseOfColumnId: '41' });
  });
});

describe('updateFieldInputSchema', () => {
  it('accepts a null references_table_id, which forgets the relation', () => {
    expect(updateFieldInputSchema.parse({ references_table_id: null })).toEqual(
      { references_table_id: null },
    );
  });

  it('rejects an empty body', () => {
    expect(updateFieldInputSchema.safeParse({}).success).toBe(false);
  });
});
