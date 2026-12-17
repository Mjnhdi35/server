# Validation in Nest 12

Docs: https://docs.nestjs.com/application/validation.md

`StandardSchemaValidationPipe` from `@nestjs/common` (Nest 12.1+) validates parameters that declare a `schema`: Zod, Valibot, ArkType or any [Standard Schema](https://standardschema.dev/) library. No classes, no reflection metadata; the parameter's type is inferred from the schema.

## Schemas (Zod shown)

```typescript
// main.ts
import { StandardSchemaValidationPipe } from '@nestjs/common';
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

```typescript
// notes.schemas.ts
import { z } from 'zod';

export const createNoteSchema = z.object({ title: z.string().trim().min(1).max(200) });
export type CreateNote = z.infer<typeof createNoteSchema>;

// Any subset; a field that's present must be valid, and null is rejected.
export const updateNoteSchema = z
  .object({ title: z.string().trim().min(1).max(200), archived: z.boolean() })
  .partial();
export type UpdateNote = z.infer<typeof updateNoteSchema>;

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});
```

```typescript
// notes.controller.ts
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';

const id = z.coerce.number().int().positive();

@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Post()
  create(@Body({ schema: createNoteSchema }) body: CreateNote) {
    return this.notes.create(body);
  }

  @Get()
  list(@Query({ schema: listQuerySchema }) query: z.infer<typeof listQuerySchema>) {
    return this.notes.list(query);
  }

  @Patch(':id')
  update(@Param('id', { schema: id }) noteId: number, @Body({ schema: updateNoteSchema }) body: UpdateNote) {
    return this.notes.update(noteId, body);
  }
}
```

- `schema` works on `@Body()`, `@Query()`, `@Param()`, on a single property (`@Body('email', { schema: z.email() })`), and on custom decorators from `createParamDecorator()`.
- Path and query values are strings: use `z.coerce.number()` for numbers.
- By default the handler receives the schema's output (coerced, defaulted, transformed). `new StandardSchemaValidationPipe({ transform: false })` passes the input through instead.
- Failures are 400 with `message` as an array of strings prefixed by the property path, e.g. `"title: Too small: expected string to have >=1 characters"`.
- Unknown keys: `z.object()` strips them, `z.strictObject()` rejects them (`Unrecognized key: "age"`).
- Booleans in query strings: `z.stringbool()` (`"true"`, `"1"`, `"yes"` → true; `"false"`, `"0"`, `"no"` → false; anything else is a 400). `z.coerce.boolean()` is JavaScript's `Boolean()`: any non-empty string, `"false"` included, is `true` (checked, Zod 4.6).
- An empty PATCH body (`{}`) passes `.partial()`. If the contract requires at least one field, add `.refine((v) => Object.keys(v).length > 0, 'Nothing to update')`.
- The same schemas describe the API in `@nestjs/swagger` (Zod 4.2+ converts itself): see the `nestjs-production` skill.
