import { HttpStatus } from '@nestjs/common';

/** The body of every response, success or error. */
export type ApiResponse = {
  readonly status: number;
  readonly code: string;
  readonly message: string | null;
  readonly data: unknown;
  readonly meta: Readonly<Record<string, unknown>> | null;
};

/** Returned by a handler whose response carries meta, such as the cursor of a list. */
export class WithMeta {
  constructor(
    readonly data: unknown,
    readonly meta: Readonly<Record<string, unknown>>,
  ) {}
}

export function successResponse(status: number, result: unknown): ApiResponse {
  const { data, meta } =
    result instanceof WithMeta
      ? result
      : { data: result === undefined ? null : result, meta: null };
  return { status, code: statusName(status), message: null, data, meta };
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): ApiResponse {
  return {
    status,
    code,
    message,
    data: null,
    meta: details === undefined ? null : { details },
  };
}

function statusName(status: number): string {
  const name: string | undefined = HttpStatus[status];
  return name ?? 'OK';
}
