/** Knex passes the mysql2 driver error on as it is, with the MySQL error name in `code`. */
export function mysqlErrorCode(error: unknown): string | null {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : null;
}

export function isMysqlDuplicateEntry(error: unknown): boolean {
  return mysqlErrorCode(error) === 'ER_DUP_ENTRY';
}
