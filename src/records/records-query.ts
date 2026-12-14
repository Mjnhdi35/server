import { z } from 'zod';

const ID_PATTERN = /^\d{1,20}$/;

const listQuerySchema = z.strictObject({
  limit: z.string().regex(/^\d+$/).optional(),
  after: z.string().regex(ID_PATTERN).optional(),
  filter: z.record(z.string(), z.string()).optional(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export type ParsedListQuery =
  { readonly ok: true; readonly value: ListQuery } | { readonly ok: false };

export function parseListQuery(raw: unknown): ParsedListQuery {
  const parsed = listQuerySchema.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
}
