# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- There are no migrations (ADR-0015): `db:bootstrap` creates the system tables from
  `src/core/bootstrap/bootstrap.json` (format 6). `db:migrate`, `db:migration:*` and
  `db:migrate:prod` are removed; `db:bootstrap:prod` is new. An existing database needs
  `db:reset`.
- New dependencies `express`, `awilix` and `jose`, for the move away from NestJS.
- `table_registry` (ADR-0014): `label` is now `display_name`; new `is_singleton`, `is_hidden`,
  `sort`, `created_at`, `updated_at` and `created_by`; `primary_column_id` is gone, because the
  primary key is always `id`. `system-tables.json` is now format 5. Run `db:migrate`, then
  `db:bootstrap`.
- `POST /api/table_registry` creates the physical table instead of registering an existing one
  (ADR-0012), and answers `TABLE_EXISTS` when the database already has that name. Columns take
  `max_length`, `precision`, `scale` and `enum_values` (ADR-0013). Only an administrator can
  write `table_registry` and `column_registry`. `changeset_log` has a `status`; run
  `db:migrate`.
- The registry is normalized in three tables (ADR-0010). `table_registry.primary_column_id`
  replaces `is_primary_key`; `column_registry.unique_key` replaces `is_unique` and holds
  unique sets of several columns; a relation is `references_table_id` and `on_delete` on its
  foreign key column, and an alias is a `column_registry` row with `kind: "alias"`.
  `table_permissions.table_id` replaces `table_name`. Foreign keys between registry rows let
  MySQL refuse a second primary key, an alias that reuses a field name or sits on the wrong
  table, and a permission on an unregistered table. `system-tables.json` is now format 3.
- Registering a table or a column checks it against the database and stores the limits the
  database sets: `max_length`, `numeric_precision`, `numeric_scale` and `enum_values`
  (ADR-0011). Values outside them, and MySQL value errors, answer 422 instead of 500. New
  column types `decimal` and `enum`; `format` (`email`) and `label` on columns; `label` and
  `soft_delete_column_id` on tables. `DELETE /api/users/:id` now sets `deleted_at`, and
  deleted users are no longer listed. `system-tables.json` is now format 4.
- A column added to a table with aliases takes the place after the last alias, instead of
  colliding with it.

### Removed

- `docs/runtime-metadata/`, a stale dump that still listed TypeORM.
- `relation_registry` and `/api/relation_registry`. Relations and aliases are written through
  `/api/column_registry`; the migration moves every existing row.

### Added

- `relation_registry` (ADR-0009): one row per foreign key, with an optional alias that reads
  the records pointing back. `fields` follows many-to-one, one-to-many, one-to-one and
  many-to-many (through a junction table) relations up to three levels, with at most 100
  related records per parent. Deleting a record that a foreign key still points to answers
  `RECORD_REFERENCED` (409).
- Rename and drop tables and columns, and reference another table, through the registry rows.
- List parameters `filter` with operators, `sort`, `fields` with referenced records, and
  `offset`.
- Table registry foundation (ADR-0007), in `src/registry/`: bootstrap document schema
  validated with Zod, logical column types, a changeset engine that records `pending`,
  `applied` and `failed` states, and a repository that parses every registry row with Zod.
- An integration test that compares `system-tables.json` with the columns, types and
  nullability the migrations create.
- Bootstrap command for the registry tables (`npm run db:bootstrap`).
- `npm run db:reset`, which drops every table of the local database, migrates and runs
  the bootstrap, and `docs/engineering/database-workflow.md`, which says when to run a
  migration, the bootstrap, a reset, and what hot reload does not do.
- `/api/<table>`, one CRUD API for every registered table, the two registry tables included.
  It replaces `/records/<table>` and `/schema/tables`.
- Runtime metadata dump of NestJS and the database tables:
  `node dist/introspection/dump-metadata.js <directory>`.
- `COLUMN_TYPES`, one definition per column type for validation, reading and filters.
- Integration tests against MySQL in a dedicated `registry_it` database
  (`npm run test:integration`).

- `typecheck` script (`tsc --noEmit`).
- MySQL 8.4 service in `docker-compose.yml`, configured from `.env.${APP_ENV}`.
- Environment validation with Zod (`src/config/env.schema.ts`) through `@nestjs/config`.
  The app refuses to start when a required variable is missing; there are no defaults.
- `.env.example` as the template for local settings.
- GitHub Actions CI workflow that runs lint, unit tests, end-to-end tests, and build
  on Node.js 26 for pushes and pull requests to `main`.
- Pull request template with Summary, Changes, Testing, Risks, and Checklist sections.
- Git workflow guide in `docs/git-workflow.md`.
- This changelog.

### Changed

- Users, roles, role assignments and permissions are managed through `/api/users`,
  `/api/roles`, `/api/user_roles` and `/api/table_permissions` (ADR-0008). `/users`, `/roles`
  and `/users/:userId/roles` are removed.
- Access is checked per table and action instead of by permission name. A migration converts
  the old permission names into `table_permissions` rows and marks `admin` as an admin role.
- The registry knows `uuid` and `datetime` columns, `uuid` primary keys, and hidden and
  read-only columns.
- Auth, the readiness check and `db:seed:admin` use Knex.
- Knex migrations, written with Knex's schema builder, replace the TypeORM migrations, and a
  new migration creates `table_registry`, `column_registry` and `changeset_log`.
- The registry no longer creates, alters or drops tables. A registry request changes only
  registry rows, and refuses a table or column that no migration has created. `?confirm=` is
  gone, and the changeset recovery at startup is removed.
- Every response, success or error, has the shape `{ status, code, message, data, meta }`.
  `DELETE` answers 200 instead of 204, and `/health` and `/ready` use the same shape.
- Knex builds the SQL for the registry and for dynamic tables. One schema overview in memory
  replaces the planner and the cache per table (ADR-0007).
- CI runs on pull requests to `main` only. It no longer runs a second time after each merge.
- The end-to-end job starts MySQL with Docker Compose and runs with `APP_ENV=ci`.
- `PORT` is read from the validated configuration instead of falling back to `3000`.
- Protected `main` with a ruleset that requires a pull request and passing CI.
- Rewrote `README.md` for this project, replacing the NestJS starter template text.

### Removed

- `reference_table` and `reference_column` of `column_registry`; a migration moves them to
  `relation_registry`. `system-tables.json` is now format 2, with a `relations` list.
- TypeORM: the `typeorm` and `@nestjs/typeorm` packages, the entities, the data source, the
  `db:schema:log` script and the entity part of the runtime metadata dump. Knex is the only
  query layer.

### Fixed

- Creating a table whose name an unregistered table already uses returns 409.
- A string longer than 255 characters returns 422 instead of a database error.

- Unit and end-to-end Vitest configurations now skip `.claude/`, so source copies in
  local Claude Code worktrees are not tested twice.

No release has been tagged yet. The starting point is the NestJS application skeleton
(`9bfffec`), which has a sample `GET /` endpoint, a unit test, and an end-to-end test.
