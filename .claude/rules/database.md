# Database and migrations

Reference for Knex migrations and the schema builder: https://knexjs.org/guide/migrations.html and https://knexjs.org/guide/schema-builder.html. Read them before changing the schema. The app reads and writes only through Knex.

## Commands

Use only these scripts. Do not call `knex` or `mysql` directly.

Local development and CI (run from the repository root with `tsx`):

- `npm run db:migration:show`: lists applied and pending migrations.
- `npm run db:migrate`: applies pending migrations.
- `npm run db:migration:revert`: undoes the last applied migration.
- `npm run db:bootstrap`: registers the system tables that are missing from the registry.
- `npm run db:reset`: drops every table of `DB_NAME`, applies every migration and runs the bootstrap. Every row is lost; it refuses `NODE_ENV=production`.

When to run which, and what hot reload does not do: [docs/engineering/database-workflow.md](../../docs/engineering/database-workflow.md).

Production (run from the repository root with `node`, after the build, as a release step by a person): `npm run build`, then `npm run db:migrate:prod`.

## Changing the schema

1. Add a file `src/database/migrations/<YYYYMMDDHHMMSS>-<what-changed>.ts` that exports `up(knex)` and `down(knex)`.
2. Write both with Knex's schema builder (`knex.schema.createTable`, `alterTable`, ...) and query builder (`knex('roles').insert(...)`). `down` undoes `up` exactly.
3. Add the file to the end of `MIGRATIONS` in `src/database/migrations/index.ts`.
4. If a system table changed (the registry tables and `users`, `roles`, `user_roles`, `table_permissions`), change `src/registry/bootstrap/system-tables.json` to match. `test/registry/system-tables.integration-spec.ts` compares the two and fails until they agree.
5. Run `db:migrate`, then `db:bootstrap` to register the system tables.
6. Run `db:migration:revert`, then `db:migrate` again, and run `npm run test:integration` and `npm run test:e2e`.

## Rules

- Do not write SQL as strings in a migration: no `knex.raw` and no query text. The only exceptions are the helpers in `src/database/schema-columns.ts`, for what the builder cannot express: two column definitions and renaming a column in place. Add a helper there, with its reason, when the builder cannot express another one.
- Never edit a migration that has been applied or pushed. Create a new migration instead.
- Never change the database directly, and never use `synchronize: true` or any tool that changes the schema without a migration.
- Every table is created and changed by a migration: the application tables, the registry tables (`table_registry`, `column_registry`, `changeset_log`) and the tables that users register. The app never creates, alters or drops a table at runtime; a registry row only describes a table that a migration has created (ADR-0007).
- Run database scripts only against the local database (`.env.local`) or the CI database (`.env.ci`).
- The local database is shared by all worktrees. Run database scripts and e2e tests in one worktree at a time.
- Validate request bodies with zod schemas passed to `@Body({ schema })`. Do not add `class-validator`.
