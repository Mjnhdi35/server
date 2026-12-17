import { assertUniqueKeysInDatabase } from './database-columns.js';

describe('assertUniqueKeysInDatabase', () => {
  const columns = [
    { name: 'user_id', uniqueKey: 'pair' },
    { name: 'role_id', uniqueKey: 'pair' },
    { name: 'note', uniqueKey: null },
  ];

  it('accepts a unique set that a unique index covers in any order', () => {
    expect(() =>
      assertUniqueKeysInDatabase('user_roles', columns, [
        ['role_id', 'user_id'],
      ]),
    ).not.toThrow();
  });

  it('refuses a unique set without a matching unique index', () => {
    expect(() =>
      assertUniqueKeysInDatabase('user_roles', columns, [['user_id']]),
    ).toThrow(expect.objectContaining({ code: 'UNIQUE_KEY_NOT_IN_DATABASE' }));
  });
});
