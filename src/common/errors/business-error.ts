import { HttpStatus } from '@nestjs/common';

export type BusinessErrorStatus =
  | HttpStatus.BAD_REQUEST
  | HttpStatus.FORBIDDEN
  | HttpStatus.NOT_FOUND
  | HttpStatus.CONFLICT
  | HttpStatus.UNPROCESSABLE_ENTITY
  | HttpStatus.SERVICE_UNAVAILABLE;

export class BusinessError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: BusinessErrorStatus = HttpStatus.UNPROCESSABLE_ENTITY,
  ) {
    super(message);
    this.name = 'BusinessError';
  }
}
