import {
  createTableInputSchema,
  userColumnInputSchema,
} from './schema.input.js';

describe('createTableInputSchema', () => {
  it('rejects a table name that is not lowercase snake_case before any lookup', () => {
    const result = createTableInputSchema.safeParse({
      name: 'Books',
      columns: [],
    });

    expect(result.success).toBe(false);
  });

  it('accepts a lowercase snake_case table name', () => {
    const result = createTableInputSchema.safeParse({
      name: 'order_lines',
      columns: [],
    });

    expect(result.success).toBe(true);
  });
});

describe('userColumnInputSchema', () => {
  it('rejects a column name that is not lowercase snake_case', () => {
    const result = userColumnInputSchema.safeParse({
      name: 'Title',
      type: 'string',
    });

    expect(result.success).toBe(false);
  });
});
