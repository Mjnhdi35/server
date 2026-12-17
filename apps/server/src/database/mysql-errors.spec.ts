import { describe, expect, it } from 'vitest';
import { isMysqlDuplicateEntry } from './mysql-errors.js';

function driverError(code: string): Error {
  return Object.assign(new Error('driver'), { code });
}

describe('isMysqlDuplicateEntry', () => {
  it('recognizes a duplicate-entry error from the MySQL driver', () => {
    expect(isMysqlDuplicateEntry(driverError('ER_DUP_ENTRY'))).toBe(true);
  });

  it('ignores other MySQL errors', () => {
    expect(isMysqlDuplicateEntry(driverError('ER_NO_SUCH_TABLE'))).toBe(false);
  });

  it('ignores errors without a driver code', () => {
    expect(isMysqlDuplicateEntry(new Error('ER_DUP_ENTRY'))).toBe(false);
  });
});
