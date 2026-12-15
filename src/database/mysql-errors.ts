import { QueryFailedError } from 'typeorm';

/** TypeORM wraps the driver error; Knex passes it on as it is. */
export function mysqlErrorCode(error: unknown): string | null {
  const cause: unknown =
    error instanceof QueryFailedError ? error.driverError : error;
  return typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    typeof cause.code === 'string'
    ? cause.code
    : null;
}

export function isMysqlDuplicateEntry(error: unknown): boolean {
  return mysqlErrorCode(error) === 'ER_DUP_ENTRY';
}
