# ADR-0007: Table registry, bootstrap and changesets

- Status: Accepted (amended 2026-12-14: the registry tables are physical tables described by the bootstrap; amended again 2026-12-14: Knex builds the SQL, runtime changes no longer go through a planner, and the registry is read as one schema overview)
- Date: 2026-12-14
- Implemented in: `feat/table-registry`.

## Context

The product is a general data platform, not a content management system. Users will create tables of any domain, such as customers for a CRM, posts for a blog, or orders, through the API or the UI. The system must know every table and column it manages, and it must be able to change them while it runs.

Three constraints shape the design:

- Table and column definitions must be data stored in the database, so that the system can read them at runtime and so that users can change them without a deploy.
- Queries run against physical MySQL tables. The definitions describe those tables and must match them. The registry is metadata about physical tables, and it is not a replacement for them.
- In MySQL, DDL statements such as `CREATE TABLE` and `ALTER TABLE` cause an implicit commit. A DDL statement cannot be rolled back together with the `INSERT` statements that register it.

Directus stores its own configuration in `directus_*` system tables and creates tables through its API. Strapi keeps schema in `schema.json` files and synchronizes the database at startup. Strapi restarts its server after a change, which this product cannot do. Directus is the model for this design: it reads the whole schema into memory at runtime, serves every table with one service, and builds its SQL with Knex, because an entity class cannot exist for a table that is created while the app runs.

## Decision

1. **Glossary.** A _table_ is a set of records that users create. A _column_ is a field of a table. A _record_ is one row of a table. Words specific to one kind of product, such as "collection" or "content type", are not used in code or in the database.

2. **Registry tables are physical tables.** `table_registry` and `column_registry` are ordinary MySQL tables. Like every other system table, they are described in the bootstrap document and created by a changeset. No DDL for them is written in code, and no TypeORM entity or migration defines them.
   - `table_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `name VARCHAR(64) NOT NULL UNIQUE`, `description VARCHAR(255) NULL`, `is_system BOOLEAN NOT NULL DEFAULT FALSE`, `version INT NOT NULL`, timestamps.
   - `column_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `table_id BIGINT UNSIGNED NOT NULL` referencing `table_registry.id` with `ON DELETE CASCADE`, `name VARCHAR(64) NOT NULL`, `column_type VARCHAR(32) NOT NULL` (a logical type, not a MySQL type), `is_required`, `is_unique`, `is_primary_key`, `is_auto_increment`, `reference_table VARCHAR(64) NULL`, `reference_column VARCHAR(64) NULL` (a reference always cascades on delete), `position`, with unique indexes on `(table_id, name)` and `(table_id, position)`. The four columns added in this amendment let the registry describe every column that the bootstrap describes, so that the definition can be read back without loss.

3. **Bootstrap.** A bootstrap JSON document with a `format` number describes every system table and the initial rows of the registry. The document is validated with Zod before use. A column in the document has a logical type and may be marked as the primary key or auto-increment, and may reference another table's column with `ON DELETE CASCADE`. The logical types are `string`, `integer`, `bigint` (unsigned) and `boolean`. Code looks up registry rows by `name`, never by `id`. Ids are assigned by the database and are not part of any snapshot.

4. **Bootstrap order.** Applying the bootstrap is a changeset run in two phases. First, every table is created, referenced tables before the tables that reference them. Second, the registry rows of every table and column are written. The first phase can create `table_registry` only because the bootstrap describes it, so no table is written to the registry before it exists.

5. **Changesets.** Every change to the database structure is a changeset: a list of operations. The operations are `createTable`, `renameTable`, `dropTable`, `addColumn`, `renameColumn` and `dropColumn`. One operation covers both the physical table and its registry rows. `TablesService` and `ColumnsService` check a runtime request against the registry and define one operation. The bootstrap compares its document with the registry and defines one operation for each missing table or column. An engine runs the changeset. Knex builds the SQL, and it also reads and writes the registry. No TypeORM entity describes a registry table or a user table; TypeORM serves only the application's own tables (point 13).

6. **Physical user tables.** Each user table is one physical MySQL table, created by a changeset. Records are rows of that table. The engine does not store records in a shared table or in JSON.

7. **Changeset log.** Each changeset that runs after bootstrap is recorded in the system table `changeset_log` with a status: `pending`, `applied` or `failed`. The row keeps two more columns: `operations`, the changeset as JSON text, so that a recovery step can run it again without the caller; and `ddl_done`, the number of DDL statements that have completed. The table is described by the bootstrap document, like every system table, and `operations` uses a logical type `text`, stored as MEDIUMTEXT. Changesets run before this table exists are idempotent and are not logged.

8. **Order of writes.** Because DDL is not transactional in MySQL, a changeset is run in this order: insert the row as `pending` with its `operations` and `ddl_done = 0`; run each DDL statement in turn, and after each one set `ddl_done` to the number of statements completed; then, in one transaction, write the registry rows and set the status to `applied`. The status is set in the same transaction as the registry rows, so the two cannot disagree. On startup, a recovery step reads every `pending` changeset, skips the statements already counted in `ddl_done`, runs the rest, and then performs the transaction in step 8. A changeset that fails in any step is marked `failed` with its message, and the error is not hidden.
   The window that remains: if the process stops after a DDL statement succeeds and before `ddl_done` is updated, recovery runs that statement again. MySQL then reports the object as existing, and the changeset is marked `failed` with that message. This is the only case that needs an operator, and it is reported instead of being guessed.

9. **Concurrency.** Only one instance applies a changeset at a time. The lock is held by a Redis lock for the duration of a changeset, and a changeset that holds the lock writes nothing else.

10. **Versions and cache.** `table_registry.version` increases whenever a table or its columns change. Each instance keeps the whole registry in memory as one schema overview, and drops it when a change is announced on a Redis channel or when its connection to Redis is restored. A schema change always reads the registry itself, inside the lock. Application code does not reload modules or register routes at runtime.

11. **Generic routes.** Record endpoints are one controller that reads the schema overview at request time: `/api/:table`, where `:table` is the `name` in `table_registry`. No route is registered per table. The registry tables use the same routes: a `POST`, `PATCH` or `DELETE` on a row of `table_registry` or `column_registry` changes the physical table. `changeset_log` is not served. A query string becomes a tree in which every name is a registered column, before any SQL is built. Permissions remain data (ADR-0006).

    Dropping a table or a column that belongs to a table with records needs `?confirm=<name>`. A table that another table references cannot be dropped before the column that references it.

12. **Bootstrap is an explicit command.** Applying the bootstrap is done by a command, not by app startup.

13. **Migrations.** The tables of the application itself (`users`, `roles`, `permissions`, `role_permissions`, `user_roles`) stay under TypeORM migrations (ADR-0005, ADR-0006). Tables described by the bootstrap document, system or user, are changed only by changesets. The rule in `.claude/rules/database.md` that every schema change goes through a migration applies to the application's own tables. Updating that rule is a separate change.

## Consequences

- Easier: the structure of the database is described in one place. Runtime table creation needs no deploy, and a snapshot can be exported and reviewed in git. Registry and user tables are both physical tables, so queries use the same MySQL features.
- Harder: the system must handle partial failures of DDL explicitly. Changes to the registry are as careful as changes to user data. The bootstrap needs a vocabulary for keys and references. Two database connections and two schema tools exist (migrations for the application, changesets for bootstrap-managed tables), and the boundary between them must be kept in review.
- Open:
  - Options specific to a column type (for example the maximum length of a string). Options are either a JSON column in `column_registry` validated by the type's Zod schema, or typed columns. Not decided.
  - Physical naming of user tables, including a prefix, and the list of reserved names that cannot be used.
  - Whether the registry and bootstrap use English or Vietnamese descriptions.
  - Adding a required column to a table that already has records.
  - Dynamic OpenAPI for generic routes.
