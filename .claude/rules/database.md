# Database and migrations

Reference for TypeORM: https://typeorm.io/docs/advanced-topics/migrations/ and the `nestjs:nestjs-data` skill. Read them before changing the schema.

## Commands

Use only these scripts. Do not call `typeorm`, `mysql`, or raw SQL directly.

Local development and CI (run from the repository root; the scripts call `tsx` and TypeORM with paths relative to the root):

- `npm run db:migration:show`: lists applied and pending migrations.
- `npm run db:migration:generate -- src/database/migrations/<Name>`: generates a migration from the difference between entities and the database.
- `npm run db:migrate`: applies pending migrations.
- `npm run db:migration:revert`: undoes the last applied migration.
- `npm run db:schema:log`: prints the SQL needed to make the database match the entities. No output means they match.

Production (run from the repository root with `node`, after the build, as a release step by a person): `npm run build`, then `npm run db:migrate:prod`.

## Changing the schema

1. Change the entity in `src/**/*.entity.ts`.
2. Run `db:migration:generate` with a name that says what changed.
3. Read the generated SQL. Add the migration class to the `migrations` list in `src/database/database.options.ts`.
4. Run `db:migrate`, then `db:schema:log`. It must print nothing.
5. Run `npm run test:e2e`.
6. If something is wrong, run `db:migration:revert`, fix the entity or migration, and generate again.

## Rules

- Never write migration SQL by hand, and never edit a migration that has been applied or pushed. Create a new migration instead.
- Never change the database directly, and never use `synchronize: true`, `drizzle-kit push`, or any tool that changes the schema without a migration.
- Run database scripts only against the local database (`.env.local`) or the CI database (`.env.ci`).
- The local database is shared by all worktrees. Run database scripts and e2e tests in one worktree at a time.
- Validate request bodies with zod schemas passed to `@Body({ schema })`. Do not add `class-validator`.
