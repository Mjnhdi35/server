# server

A NestJS backend application written in TypeScript (ESM).

> **Status:** early-stage. The foundation is in place: validated configuration,
> MySQL with Knex migrations, Redis, health and readiness checks, rate limiting, sign-up and
> sign-in with bearer tokens, and access per table and action. Tables are created by
> migrations, described in the table registry, and served at `/api/<table>`
> ([ADR-0007](docs/adr/0007-table-registry-and-changesets.md)). Users, roles and permissions
> are system tables served the same way ([ADR-0008](docs/adr/0008-users-and-roles-in-the-registry.md)).

## Requirements

- Node.js 26 LTS (the version used in CI)
- pnpm (the lockfile is `pnpm-lock.yaml`)

## Getting started

Start MySQL, then the app:

```bash
cp .env.example .env.local   # then change the passwords in .env.local
docker compose up -d --wait mysql
pnpm install --frozen-lockfile
pnpm run db:reset
pnpm run start:dev
```

When to run a migration, the bootstrap or a reset, and what hot reload does not do:
[docs/engineering/database-workflow.md](docs/engineering/database-workflow.md).

## Configuration

The environment is read from `.env.${APP_ENV}`. `APP_ENV` defaults to `local`, so
the app reads `.env.local`. CI sets `APP_ENV=ci` and reads `.env.ci`.

Every variable is validated at startup by the Zod schema in
[src/config/env.schema.ts](src/config/env.schema.ts). The app stops with an error
if a variable is missing or invalid; there are no defaults.

Docker Compose reads the same file. `docker compose` uses `APP_ENV` to pick the
file, so start MySQL with the same `APP_ENV` as the app.

For the MySQL service, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, and
`DB_PASSWORD` must match the `MYSQL_*` variables in the same file.

## Scripts

| Command                             | Description                                                   |
| ----------------------------------- | ------------------------------------------------------------- |
| `pnpm run start`                    | Start the application once                                    |
| `pnpm run start:dev`                | Start in watch mode                                           |
| `pnpm run start:debug`              | Start with the debugger attached, in watch mode               |
| `pnpm run build`                    | Compile to `dist/` with the Nest CLI                          |
| `pnpm run typecheck`                | Type-check the project without emitting files                 |
| `pnpm run start:prod`               | Run the compiled app from `dist/main.js` (run `build` first)  |
| `pnpm run lint`                     | Lint `src/` and `test/` with ESLint (type-aware)              |
| `pnpm run format`                   | Format `src/` and `test/` with Prettier                       |
| `pnpm test`                         | Run unit tests (`**/*.spec.ts`) with Vitest                   |
| `pnpm run test:watch`               | Run unit tests in watch mode                                  |
| `pnpm run test:cov`                 | Run unit tests with coverage                                  |
| `pnpm run test:e2e`                 | Run end-to-end tests (`**/*.e2e-spec.ts`)                     |
| `pnpm run db:migrate`               | Apply pending Knex migrations (local `.env.local`)            |
| `pnpm run db:migration:show`        | List applied and pending migrations                           |
| `pnpm run db:migration:revert`      | Undo the last applied migration                               |
| `pnpm run db:bootstrap`             | Register the system tables that are missing from the registry |
| `pnpm run db:reset`                 | Drop every table, migrate and bootstrap (deletes all data)    |
| `pnpm run db:seed:admin -- <email>` | Grant the admin role to the user with this email              |

## HTTP endpoints

| Method and path                                                     | Purpose                                      |
| ------------------------------------------------------------------- | -------------------------------------------- |
| `GET /health`                                                       | Liveness, no dependencies checked            |
| `GET /ready`                                                        | Readiness: MySQL and Redis must be reachable |
| `POST /auth/sign-up`                                                | Create a user                                |
| `POST /auth/sign-in`                                                | Exchange credentials for tokens              |
| `POST /auth/token/refresh`                                          | Rotate a refresh token                       |
| `POST /auth/token/revoke`                                           | Revoke a refresh token                       |
| `GET /me`                                                           | The signed-in user                           |
| `GET`, `POST /api/:table`; `GET`, `PATCH`, `DELETE /api/:table/:id` | Rows of every registered table               |

## Project structure

```
src/
  main.ts                  # Bootstraps the app and listens on PORT
  app.module.ts            # Root module: configuration, database, Redis, auth
  auth/                    # Sign-up, sign-in, tokens, guards (ADR-0006)
  users/                   # Users for sign-in, read through Knex
  access/                  # Access per table and action, admin roles (ADR-0008)
  health/                  # Health and readiness checks
  redis/                   # Redis connection
  database/                # Knex migrations, admin seed
  config/                  # Zod schema for environment variables
  registry/                # Table registry: schema overview, changesets, bootstrap (ADR-0007)
    bootstrap/             # system-tables.json, the bootstrap of the registry itself
    column-type.ts         # COLUMN_TYPES: validation and reading of each type
  schema/                  # Registers, renames and unregisters tables and columns
  records/                 # CRUD API for the rows of every registered table
  introspection/           # Dumps the runtime metadata of NestJS and the database
test/
  *.e2e-spec.ts           # End-to-end tests (HTTP wiring)
  registry/               # Registry integration tests against MySQL
docker-compose.yml         # MySQL 8.4 and Redis for local development and CI
```

Unit tests sit next to the code they cover. End-to-end tests live in `test/`.
Integration tests for the registry run against a separate database, `registry_it`,
so they never touch the application database.

## Dynamic tables

`table_registry` and `column_registry` come first: they describe every dynamic table, its columns, its
relations and its aliases (ADR-0010).
Migrations create the system tables, the registry tables included. The bootstrap then registers
the system tables, and can run again safely:

```bash
pnpm run db:migrate
```

```bash
pnpm run db:bootstrap
```

`POST /api/table_registry` creates a new table in the database while the app runs (ADR-0012). The
name of a table in `table_registry` is its name in the API: the table `book` is served at
`/api/book`. The other registry requests still change only registry rows. Only an administrator can
write `table_registry` and `column_registry`.

| Request                                                                                              | Effect                                                                   |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `POST /api/table_registry` `{"name":"book"}`                                                         | Creates the table `book` with an `id` key                                |
| `PATCH /api/table_registry/5` `{"name":"novel"}`                                                     | Follows a table that a migration renamed                                 |
| `DELETE /api/table_registry/5`                                                                       | Unregisters the table; the table and records stay                        |
| `POST /api/column_registry` `{"table_id":5,"name":"title","column_type":"string"}`                   | Registers the column `title`, which must exist                           |
| `PATCH /api/column_registry/31` `{"name":"heading"}`                                                 | Follows a column that a migration renamed                                |
| `DELETE /api/column_registry/31`                                                                     | Unregisters the column; the column stays                                 |
| `PATCH /api/column_registry/32` `{"references_table_id":4}`                                          | Describes the foreign key `book.author_id` to `author`, which must exist |
| `POST /api/column_registry` `{"table_id":4,"name":"books","kind":"alias","inverse_of_column_id":32}` | Adds the field `books` to `author`, which reads the books of an author   |
| `PATCH /api/column_registry/40` `{"name":"works"}`                                                   | Renames that alias                                                       |
| `DELETE /api/column_registry/40`                                                                     | Removes the alias                                                        |
| `PATCH /api/column_registry/32` `{"references_table_id":null}`                                       | Removes the description and its alias; the foreign key stays             |

Column types are `string`, `text`, `integer`, `bigint`, `boolean`, `uuid`, `datetime`, `decimal`
(sent and returned as a string such as `"12.50"`) and `enum`. The list is fixed in code: a UI picks a
type, it cannot add one. When a column is registered, the app checks it against the database and
stores the limits the database sets (ADR-0011): the length of a `varchar`, the precision and scale
of a `decimal`, the values of an `enum`. A value outside them answers 422. Registration answers 422
when the type does not fit the database column, when a `NOT NULL` column without a default is not
`is_required`, or when a `unique_key` has no unique index. The client cannot send these limits for a
column that already exists (ADR-0013).

A table also takes `display_name`, `description`, `is_singleton`, `is_hidden` and `sort`, and
records `created_at`, `updated_at` and `created_by` (ADR-0014). A UI may set `label` on a column, `format: "email"` on a string column, and
`soft_delete_column` (on create) or `soft_delete_column_id` (`PATCH /api/table_registry/:id`): a
read-only, optional `datetime` column. With it, reads skip deleted rows and `DELETE` sets the column
instead of removing the row; `users.deleted_at` works this way. System tables cannot be changed.
A relation (ADR-0009) describes one foreign key that a migration created. Its column reads the
referenced record (`fields=author_id.name`), and its optional alias reads the records that point
back (`fields=books.title` on `author`). A many-to-many relation is a junction table with two
relations.

Every table, the registry included, takes the same list parameters:

| Parameter         | Example                                                                       |
| ----------------- | ----------------------------------------------------------------------------- |
| `filter`          | `filter[title]=Dune`, `filter[pages][gte]=100`                                |
| `sort`            | `sort=-pages,title`                                                           |
| `fields`          | `fields=title,author_id.name` reads the referenced record; up to three levels |
| `limit`, `offset` | `limit=20&offset=40`                                                          |
| `after`           | `after=20`, the `meta.nextCursor` of the page before                          |

The filter operators are `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `in`, `contains` and `null`.

`POST /api/table_registry` also takes the columns, to create a whole table in one request:
`{"name":"book","columns":[{"name":"title","column_type":"string"}]}`. A new column also takes
`max_length` (string), `precision` and `scale` (decimal) or `enum_values` (enum). `key_type` is
`bigint` (default) or `uuid`. A name that the database already has answers `TABLE_EXISTS`.

Every response, success or error, has the same shape:

```json
{
  "status": 200,
  "code": "OK",
  "message": null,
  "data": [],
  "meta": { "nextCursor": null }
}
```

`status` repeats the HTTP status. `code` is `OK` or `CREATED` on success, and the error code,
such as `TABLE_NOT_FOUND`, on failure. `message` explains an error and is `null` on success.
`data` is `null` on error and after a `DELETE`. `meta` holds the cursor of a list, and the
validation issues of a rejected request under `details`; otherwise it is `null`.

Every route except sign-up, sign-in and the health checks needs a bearer token. A request to
`/api/:table` also needs a role that allows its action on that table: `GET` read, `POST` create,
`PATCH` update, `DELETE` delete. An admin role allows everything (ADR-0008). Users, roles, role
assignments and permissions are the tables `users`, `roles`, `user_roles` and
`table_permissions`.

## Testing

Unit, end-to-end and integration tests use separate Vitest configurations
(`vitest.config.ts`, `vitest.config.e2e.ts`, `vitest.config.integration.ts`). All
skip `.claude/`. Integration and end-to-end tests share one MySQL server with the
application.

## Continuous integration

The workflow in [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on
pull requests to `main`. It installs dependencies with `pnpm install --frozen-lockfile`, starts MySQL
with Docker Compose (`APP_ENV=ci`), then runs lint, unit tests, end-to-end tests,
and the build on Node.js 26.

## Contributing

Branch, commit, and pull request conventions are described in
[docs/git-workflow.md](../../docs/git-workflow.md). Release history is recorded in
[CHANGELOG.md](CHANGELOG.md).

## Observability

Telemetry is not connected yet. [NestJS Observe](https://observe.nestjs.com)
is the planned destination for traces, errors, logs, and metrics. To connect it,
run:

```bash
npx @nestjs/observe link
```

This installs `@nestjs/observe`, wires it into the app, and writes
`OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` to `.env`. Until `ObserveModule` is
registered, nothing is sent.

## License

This project is private and unlicensed (`"license": "UNLICENSED"` in
`package.json`).
