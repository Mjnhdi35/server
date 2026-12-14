import { objectName, quoteIdentifier } from './mysql-identifiers.js';

describe('quoteIdentifier', () => {
  it('wraps an identifier in backticks', () => {
    expect(quoteIdentifier('customers')).toBe('`customers`');
  });
});

describe('objectName', () => {
  it('joins the prefix and parts with underscores when the result is short', () => {
    expect(objectName('uq', ['customers', 'email'])).toBe('uq_customers_email');
  });

  it('shortens a name longer than 64 characters to a prefix and a hash', () => {
    const name = objectName('uq', ['a'.repeat(60), 'b'.repeat(60)]);

    expect(name).toMatch(/^uq_[0-9a-f]{16}$/);
  });

  it('gives the same name for the same parts', () => {
    const parts = ['a'.repeat(60), 'b'.repeat(60)];

    expect(objectName('uq', parts)).toBe(objectName('uq', parts));
  });
});
