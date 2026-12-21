---
name: nestjs-data
description: Database work in this repository - Knex on MySQL, migrations, the system table bootstrap, owner-scoped queries and unique-violation mapping. Use when adding or changing persistence, a migration, or a query in apps/server.
license: MIT
---

# Persistence in apps/server

This app reads and writes only through Knex on MySQL 8.4. Repository rules are in `.claude/rules/database.md`, and they win over this skill.

## Where things live

- `src/database/knex.ts` and `knex.module.ts`: the Knex instance, provided under the `KNEX` token. Inject it with `@Inject(KNEX)`.
- `src/database/migrations/`: one file per change, registered in order in `migrations/index.ts`.
- `src/database/schema-columns.ts`: the only place for raw helpers the schema builder cannot express.
- `src/registry/bootstrap/system-tables.json`: the system tables. It must match the migrations.
- `src/database/mysql-errors.ts`: maps MySQL error codes, such as duplicate entry, to domain errors.

## Changing the schema

1. Add `src/database/migrations/<YYYYMMDDHHMMSS>-<what-changed>.ts` with `up(knex)` and `down(knex)`.
2. Use the Knex schema builder (`knex.schema.createTable`, `alterTable`). Do not write SQL strings.
3. Append the migration to the end of `MIGRATIONS` in `migrations/index.ts`.
4. If a system table changed, update `system-tables.json` to match.
5. Run `pnpm run db:migrate`, then `pnpm run db:bootstrap`.
6. Check the reversal: `pnpm run db:migration:revert`, then `pnpm run db:migrate`.

Never edit a migration that has been applied or pushed. Add a new one.

## Queries

- Use the query builder with bindings, never string concatenation. Identifiers from users must be checked against the registry before they reach a query.
- Scope by owner in the query: `where({ id, user_id: userId })`. A row that belongs to someone else is then simply not found.
- Update with `.where(...).update(changes)` and check the affected count. A count of 0 means 404.
- Map duplicate keys with `isMysqlDuplicateEntry` from `mysql-errors.ts` (MySQL code `ER_DUP_ENTRY`) and answer 409. Do not look the row up first: two concurrent requests can both pass the check.
- Page with a cursor (`WHERE id > ? ORDER BY id LIMIT ?`), not `OFFSET`.
- A check followed by a write, such as "count admins, then demote", runs inside `knex.transaction(async (trx) => ...)`.
- Never await an HTTP call or a user inside a transaction. It holds a pooled connection for the whole time.

## Times and numbers

- Store times in UTC. The CI job sets the MySQL server time zone to `+00:00`, and the app must not rely on the local time zone.
- Keep money as integer minor units.

## Known conflict

`ADR-0007` and `rules/database.md` say the app never creates, alters or drops a table at runtime. The current code does: `TablesService.create` goes through `ChangesetEngine`, which runs `createTable`, `renameTable` and `dropTable` inside requests. Until the team decides which one is right, do not add new runtime DDL, and report the conflict instead of picking a side.

## Tests

Database tests were removed from the repository in the pnpm migration. The remaining end-to-end test covers the Redis token store only. A new database behaviour needs a test that runs against a real MySQL database, and that test must be added with the change.
