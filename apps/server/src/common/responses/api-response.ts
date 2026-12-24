import { STATUS_CODES } from 'node:http';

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

/** `Not Found` → `NOT_FOUND`: the code names the envelope has always used. */
function statusName(status: number): string {
  const text = STATUS_CODES[status];
  return text === undefined
    ? 'UNKNOWN'
    : text.toUpperCase().replaceAll(' ', '_');
}
