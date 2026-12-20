import type { z } from '@monorepo/validation';
import { BusinessError } from '../common/errors/business-error.js';
import { mysqlErrorCode } from '../database/mysql-errors.js';
import { COLUMN_TYPES } from '../registry/column-type.js';
import { keyColumnOf, type StoredTable } from '../registry/table-definition.js';
import { buildRecordSchema, type RecordValue } from './record-codec.js';
import { describeIssues } from './records-query.js';

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BusinessError('INVALID_RECORD', describeIssues(parsed.error));
  }
  return parsed.data;
}

export function parseId(table: StoredTable, id: string): string {
  const key = keyColumnOf(table);
  if (!COLUMN_TYPES[key.type].input.safeParse(id).success) {
    throw new BusinessError(
      'INVALID_ID',
      `Ids of ${table.name} are ${key.type === 'uuid' ? 'UUIDs' : 'positive integers'}`,
    );
  }
  return id;
}

export function recordValues(
  table: StoredTable,
  mode: 'create' | 'update',
  body: unknown,
): Record<string, RecordValue> {
  const parsed = parseBody(buildRecordSchema(table, mode), body);
  const values: Record<string, RecordValue> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== undefined) {
      values[name] = value;
    }
  }
  return values;
}

export async function translateErrors<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    switch (mysqlErrorCode(error)) {
      case 'ER_DUP_ENTRY':
        throw new BusinessError(
          'DUPLICATE_RECORD',
          'A record with the same unique value already exists',
        );
      case 'ER_NO_REFERENCED_ROW_2':
        throw new BusinessError(
          'REFERENCE_NOT_FOUND',
          'A referenced record does not exist',
        );
      case 'ER_ROW_IS_REFERENCED_2':
        throw new BusinessError(
          'RECORD_REFERENCED',
          'Another record still references this record',
        );
      // The registry checks values first; these remain for a rule only the database knows, such
      // as a CHECK constraint, or a column changed by a later migration (ADR-0011).
      case 'ER_DATA_TOO_LONG':
      case 'ER_TRUNCATED_WRONG_VALUE':
      case 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD':
      case 'WARN_DATA_TRUNCATED':
      case 'ER_WARN_DATA_OUT_OF_RANGE':
      case 'ER_NO_DEFAULT_FOR_FIELD':
      case 'ER_BAD_NULL_ERROR':
      case 'ER_CHECK_CONSTRAINT_VIOLATED':
        throw new BusinessError(
          'INVALID_RECORD',
          'A value does not fit the rules of its column',
        );
      default:
        throw error;
    }
  }
}

export function recordNotFound(id: string): BusinessError {
  return new BusinessError('RECORD_NOT_FOUND', `Record not found: ${id}`);
}

export function rowNotUpdatable(tableName: string): BusinessError {
  return new BusinessError(
    'ROW_NOT_UPDATABLE',
    `Rows of ${tableName} cannot be changed; delete the row and create another`,
  );
}
