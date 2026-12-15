import {
  createColumnInputSchema,
  createTableInputSchema,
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
      'a reference that is not a bigint',
      {
        name: 'books',
        columns: [
          { name: 'author', column_type: 'string', reference_table: 'authors' },
        ],
      },
    ],
  ])('rejects %s', (_, input) => {
    expect(createTableInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('createColumnInputSchema', () => {
  it('reads a row of column_registry as a column', () => {
    expect(
      createColumnInputSchema.parse({
        table_id: 5,
        name: 'author_id',
        column_type: 'bigint',
        reference_table: 'authors',
      }),
    ).toEqual({
      tableId: '5',
      column: {
        name: 'author_id',
        type: 'bigint',
        isRequired: false,
        isUnique: false,
        referenceTable: 'authors',
      },
    });
  });
});
