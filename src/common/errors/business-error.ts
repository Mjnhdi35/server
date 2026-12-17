import { HttpStatus } from '@nestjs/common';

/** Every error code the API answers with, and its HTTP status. A code is defined only here. */
export const ERROR_STATUS = {
  INVALID_QUERY: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_RECORD: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_ID: HttpStatus.UNPROCESSABLE_ENTITY,
  REFERENCE_NOT_FOUND: HttpStatus.UNPROCESSABLE_ENTITY,
  TABLE_NOT_IN_DATABASE: HttpStatus.UNPROCESSABLE_ENTITY,
  COLUMN_NOT_IN_DATABASE: HttpStatus.UNPROCESSABLE_ENTITY,
  RELATION_NOT_IN_DATABASE: HttpStatus.UNPROCESSABLE_ENTITY,
  COLUMN_TYPE_MISMATCH: HttpStatus.UNPROCESSABLE_ENTITY,
  COLUMN_NEEDS_DEFAULT: HttpStatus.UNPROCESSABLE_ENTITY,
  COLUMN_MUST_BE_REQUIRED: HttpStatus.UNPROCESSABLE_ENTITY,
  UNIQUE_KEY_NOT_IN_DATABASE: HttpStatus.UNPROCESSABLE_ENTITY,
  SOFT_DELETE_COLUMN_INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  ROW_NOT_UPDATABLE: HttpStatus.UNPROCESSABLE_ENTITY,
  SYSTEM_TABLE: HttpStatus.FORBIDDEN,
  TABLE_NOT_FOUND: HttpStatus.NOT_FOUND,
  COLUMN_NOT_FOUND: HttpStatus.NOT_FOUND,
  RECORD_NOT_FOUND: HttpStatus.NOT_FOUND,
  DUPLICATE_RECORD: HttpStatus.CONFLICT,
  RECORD_REFERENCED: HttpStatus.CONFLICT,
  TABLE_EXISTS: HttpStatus.CONFLICT,
  TABLE_REFERENCED: HttpStatus.CONFLICT,
  COLUMN_EXISTS: HttpStatus.CONFLICT,
  PRIMARY_KEY_COLUMN: HttpStatus.CONFLICT,
  SOFT_DELETE_COLUMN: HttpStatus.CONFLICT,
  SCHEMA_CHANGE_IN_PROGRESS: HttpStatus.CONFLICT,
  LAST_ADMIN: HttpStatus.CONFLICT,
  REGISTRY_NOT_INITIALIZED: HttpStatus.SERVICE_UNAVAILABLE,
} as const satisfies Record<string, HttpStatus>;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class BusinessError extends Error {
  readonly status: HttpStatus;

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BusinessError';
    this.status = ERROR_STATUS[code];
  }
}
