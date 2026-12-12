import { QueryFailedError } from 'typeorm';

export function isMysqlDuplicateEntry(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    hasErrorCode(error.driverError, 'ER_DUP_ENTRY')
  );
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}
