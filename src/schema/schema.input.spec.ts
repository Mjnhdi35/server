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
        isUnique: false,
        isHidden: false,
        isReadonly: false,
      },
    });
  });
});
