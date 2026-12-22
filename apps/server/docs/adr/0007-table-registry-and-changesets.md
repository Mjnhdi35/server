# ADR-0007: Table registry, bootstrap and changesets

- Status: Accepted (amended 2026-12-14: the registry tables are physical tables described by the bootstrap; amended again 2026-12-14: Knex builds the SQL, runtime changes no longer go through a planner, and the registry is read as one schema overview; amended 2026-12-16: migrations create every table, and the registry only describes them; amended 2026-12-16 by [ADR-0008](0008-users-and-roles-in-the-registry.md): uuid keys, hidden and read-only columns, and the auth tables as system tables, points 11 and 13; amended 2026-12-21 by [ADR-0012](0012-runtime-schema-changes.md): the app changes the schema of user tables at runtime)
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

2. **Registry tables are physical tables.** `table_registry` and `column_registry` are ordinary MySQL tables, created by the Knex migration `20261216000100-create-registry-tables` (amended 2026-12-16; a changeset created them before). The bootstrap document describes the same columns. No TypeORM entity defines them.
   - `table_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `name VARCHAR(64) NOT NULL UNIQUE`, `description VARCHAR(255) NULL`, `is_system BOOLEAN NOT NULL DEFAULT FALSE`, `version INT NOT NULL`, timestamps.
   - `column_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `table_id BIGINT UNSIGNED NOT NULL` referencing `table_registry.id` with `ON DELETE CASCADE`, `name VARCHAR(64) NOT NULL`, `column_type VARCHAR(32) NOT NULL` (a logical type, not a MySQL type), `is_required`, `is_unique`, `is_primary_key`, `is_auto_increment`, `reference_table VARCHAR(64) NULL`, `reference_column VARCHAR(64) NULL` (a reference always cascades on delete), `position`, with unique indexes on `(table_id, name)` and `(table_id, position)`. The four columns added in this amendment let the registry describe every column that the bootstrap describes, so that the definition can be read back without loss.

3. **Bootstrap.** A bootstrap JSON document with a `format` number describes every system table and the initial rows of the registry. The document is validated with Zod before use. A column in the document has a logical type and may be marked as the primary key or auto-increment, and may reference another table's column with `ON DELETE CASCADE`. The logical types are `string`, `integer`, `bigint` (unsigned) and `boolean`. Code looks up registry rows by `name`, never by `id`. Ids are assigned by the database and are not part of any snapshot.

4. **Bootstrap order.** The migration creates the registry tables first. The bootstrap then writes the registry rows of every system table and column, and it refuses to run before the migration (amended 2026-12-16).

5. **Changesets.** Every change to the registry is a changeset: a list of operations. The operations are `createTable`, `renameTable`, `dropTable`, `addColumn`, `renameColumn` and `dropColumn`. An operation changes only registry rows, never the physical table (amended 2026-12-16). Registering a table or a column, or renaming one, is refused while the database has no table or column of that name. `TablesService` and `ColumnsService` check a runtime request against the registry and define one operation. The bootstrap compares its document with the registry and defines one operation for each missing table or column. An engine writes the registry rows of a changeset in one transaction. Knex reads and writes the registry. Knex is the only query layer (ADR-0008).

6. **Physical user tables.** Each user table is one physical MySQL table, created by a migration and then registered. Records are rows of that table. The engine does not store records in a shared table or in JSON.

7. **Changeset log.** Each changeset, the bootstrap included, is recorded in the system table `changeset_log` with its `name` and its `operations` as JSON text (logical type `text`, stored as MEDIUMTEXT), in the same transaction as the registry rows (amended 2026-12-16; the status, the error message and the progress counter were removed with the physical changes).

8. **Order of writes.** Removed on 2026-12-16. A changeset no longer changes a physical table, so its registry rows and its log row are written in one transaction, and no recovery step is needed.

9. **Concurrency.** Only one instance applies a changeset at a time. The lock is held by a Redis lock for the duration of a changeset, and a changeset that holds the lock writes nothing else.

10. **Versions and cache.** `table_registry.version` increases whenever a table or its columns change. Each instance keeps the whole registry in memory as one schema overview, and drops it when a change is announced on a Redis channel or when its connection to Redis is restored. A schema change always reads the registry itself, inside the lock. Application code does not reload modules or register routes at runtime.

11. **Generic routes.** Record endpoints are one controller that reads the schema overview at request time: `/api/:table`, where `:table` is the `name` in `table_registry`. No route is registered per table. The registry tables use the same routes: a `POST`, `PATCH` or `DELETE` on a row of `table_registry` or `column_registry` changes only the registry rows. `changeset_log` is not served. A query string becomes a tree in which every name is a registered column, before any SQL is built. Permissions remain data (ADR-0006).

    Deleting a registry row keeps the physical table and its records. A table that another table references cannot be removed from the registry before the column that references it.

12. **Bootstrap is an explicit command.** Applying the bootstrap is done by a command, not by app startup.

13. **Migrations.** Every table is created and changed by Knex migrations in `src/database/migrations/`, written with Knex's schema builder: the tables of the application itself (`users`, `roles`, `permissions`, `role_permissions`, `user_roles`; amended 2026-12-15, they were TypeORM migrations before), the registry tables, and the user tables (amended 2026-12-16). TypeORM and its entities are removed (ADR-0008, point 20). `.claude/rules/database.md` describes the steps.

## Consequences

- Easier: every table is created by a reviewed migration, and the app never changes the structure of the database while it runs. Registry and user tables are both physical tables, so queries use the same MySQL features.
- Harder: a new table needs a migration and a deploy before it can be registered, and the migration and its registry rows must be kept equal by hand; the registry refuses names the database does not have, but it does not compare column types. The bootstrap document and the migrations describe the system tables twice; an integration test compares their columns, types and nullability.
- Open:
  - Options specific to a column type (for example the maximum length of a string). Options are either a JSON column in `column_registry` validated by the type's Zod schema, or typed columns. Not decided.
  - Physical naming of user tables, including a prefix, and the list of reserved names that cannot be used.
  - Whether the registry and bootstrap use English or Vietnamese descriptions.
  - Adding a required column to a table that already has records.
  - Dynamic OpenAPI for generic routes.
