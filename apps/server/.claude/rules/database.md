# Database

Reference for the Knex schema builder: https://knexjs.org/guide/schema-builder.html. The app reads and writes only through Knex. There are no migrations (ADR-0015).

## Commands

Use only these scripts. Do not call `knex` or `mysql` directly.

- `pnpm run db:bootstrap`: creates the system tables, registry rows and default roles the database lacks.
- `pnpm run db:reset`: drops every table of `DB_NAME`, then bootstraps. Every row is lost; it refuses `NODE_ENV=production`.

Production (after the build, as a release step by a person): `pnpm run db:bootstrap:prod`.

## Changing a system table

1. Edit `src/core/bootstrap/bootstrap.json`, the only definition of the system tables. If it needs something the format cannot say, extend the schema, the model and the table builder in `src/core/bootstrap/`.
2. Run `db:reset` against the local database. Ask before running it when the database holds data to keep.

## Rules

- Do not write SQL as strings. The only exceptions are the helpers in `src/database/schema-columns.ts`.
- System tables are created by the bootstrap only. User tables are created and changed by the app at runtime, for administrators only, through `src/schema/` inside a changeset (ADR-0012). Today the app only creates tables; renaming, adding columns and dropping still change registry rows only.
- `src/core/` imports nothing from NestJS.
- Run database scripts only against the local database (`.env.local`) or the CI database (`.env.ci`).
- Validate request bodies with zod schemas passed to `@Body({ schema })`. Do not add `class-validator`.
