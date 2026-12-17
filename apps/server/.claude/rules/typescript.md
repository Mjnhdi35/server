---
paths:
  - 'src/**/*.ts'
  - 'test/**/*.ts'
---

# TypeScript

- `strict` is on. Do not weaken compiler options to make code compile.
- Do not use `any`. Lint rejects it. Use `unknown` for values whose shape you do not know yet, and narrow it with a type guard or a schema (for example `StandardSchemaValidationPipe`) before use.
- Avoid `as` assertions. When a value crosses a boundary (HTTP body, environment variable, JSON, database row), parse it instead of asserting it.
- Do not use the non-null assertion `!`. Narrow the value, or throw a specific error when a missing value is a bug.
- Model states that exclude each other with a discriminated union and a `kind`, `status`, or `type` field. Switch on it exhaustively with a `never` check when the union grows.
- Use `readonly` for data that should not change after construction, such as DTO and event payloads.
- Let TypeScript infer local variables and private helpers. Write explicit return types on exported functions and public service methods, where the type is part of the contract.
- Do not create generic helpers or utility types until the same shape is needed in at least two places.
- Use `import type` for type-only imports.
