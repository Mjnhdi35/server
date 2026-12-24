import type { z } from '@monorepo/validation';
import { httpErrors } from '../common/errors/http-error.js';

/** Parses a value from the request, or fails with a 400 that lists every problem. */
export function parseRequest<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.infer<Schema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw httpErrors.validation(
      result.error.issues.map((issue) => {
        const path = issue.path.map(String).join('.');
        return path === '' ? issue.message : `${path}: ${issue.message}`;
      }),
    );
  }
  return result.data;
}
