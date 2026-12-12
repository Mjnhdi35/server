import { describe, expect, it } from 'vitest';
import { QueryFailedError } from 'typeorm';
import { isMysqlDuplicateEntry } from './mysql-errors.js';

function queryFailed(code: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO `users` ...',
    [],
    Object.assign(new Error('driver'), { code }),
  );
}

describe('isMysqlDuplicateEntry', () => {
  it('recognizes a duplicate-entry error from the MySQL driver', () => {
    expect(isMysqlDuplicateEntry(queryFailed('ER_DUP_ENTRY'))).toBe(true);
  });

  it('ignores other MySQL errors', () => {
    expect(isMysqlDuplicateEntry(queryFailed('ER_NO_SUCH_TABLE'))).toBe(false);
  });

  it('ignores errors that are not query failures', () => {
    expect(isMysqlDuplicateEntry(new Error('ER_DUP_ENTRY'))).toBe(false);
  });
});
