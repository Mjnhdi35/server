# ADR-0007: Table registry, bootstrap and changesets

- Status: Accepted
- Date: 2026-12-14
- Implemented in: not yet

## Context

The product is a general data platform, not a content management system. Users will create tables of any domain, such as customers for a CRM, posts for a blog, or orders, through the API or the UI. The system must know every table and column it manages, and it must be able to change them while it runs.

Three constraints shape the design:

- Table and column definitions must be data stored in the database, so that the system can read them at runtime and so that users can change them without a deploy.
- The system must not depend on MySQL's own catalog (`information_schema`) or on InnoDB details. Its definitions are its own. MySQL is the first database engine, and it is not the source of truth for the structure of our tables.
- In MySQL, DDL statements such as `CREATE TABLE` and `ALTER TABLE` cause an implicit commit. A DDL statement cannot be rolled back together with the `INSERT` statements that register it.

Directus stores its own configuration in `directus_*` system tables and creates tables through its API. Strapi keeps schema in `schema.json` files and synchronizes the database at startup. Neither is a direct model for this design: here the database holds the definitions, and JSON is used only for bootstrap and snapshots.

## Decision

1. **Glossary.** A *table* is a set of records that users create. A *column* is a field of a table. A *record* is one row of a table. Words specific to one kind of product, such as "collection" or "content type", are not used in code or in the database.

2. **Registry tables.** Two system tables describe every table the system manages, including the system tables themselves:
   - `table_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `name VARCHAR(64) NOT NULL UNIQUE`, `description VARCHAR(255) NULL`, `is_system BOOLEAN NOT NULL DEFAULT FALSE`, `version INT NOT NULL`, timestamps.
   - `column_registry`: `id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY`, `table_id BIGINT UNSIGNED NOT NULL` referencing `table_registry.id` with `ON DELETE CASCADE`, `name VARCHAR(64) NOT NULL`, `column_type VARCHAR(32) NOT NULL` (a logical type, not a MySQL type), `is_required`, `is_unique`, `position`, with unique indexes on `(table_id, name)` and `(table_id, position)`.

3. **Bootstrap.** The DDL of these two tables is the only DDL written in code. Every other system table, and the initial rows of the registry, is described in a bootstrap JSON document with a `format` number. The document is validated with Zod before use. Code looks up registry rows by `name`, never by `id`. Ids are assigned by the database and are not part of any snapshot.

4. **Changesets.** Every change to the database structure is a changeset: an ordered list of operations, such as `createTable`, `addColumn` or `insertRegistryRow`. A planner compares the bootstrap document, or a runtime request, with the current registry and produces a changeset. The planner is a pure function. An engine executes the changeset. Each database dialect has its own engine; the first is MySQL 8.4.

5. **Changeset log.** Each changeset that runs after bootstrap is recorded in a system table `changeset_log` with a status: `pending`, `applied` or `failed`. The table is created by the bootstrap JSON, so it is registered like any other table. Changesets run before this table exists are idempotent and are not logged.

6. **Order of writes.** Because DDL is not transactional in MySQL, a changeset is run in this order: mark it `pending`, run the DDL, write the registry rows in one transaction, then mark it `applied`. If the process stops between steps, a recovery step on startup reads the `pending` changesets and decides to finish or to mark them `failed`. Every operation is written so that running it again after a partial run is safe.

7. **Concurrency.** Only one instance applies a changeset at a time. The lock is held by a Redis lock for the duration of a changeset, and a changeset that holds the lock writes nothing else.

8. **Versions and cache.** `table_registry.version` increases whenever a table or its columns change. Instances cache the compiled validation of a table by version and drop the cache when a change is announced on a Redis channel. Application code does not reload modules or register routes at runtime.

9. **Generic routes.** Record endpoints are one controller that reads the registry at request time, for example `/records/:table`. No route is registered per table. Permissions remain data (ADR-0006).

10. **Bootstrap is an explicit command.** Applying the bootstrap is done by a command, not by app startup, until the planner and engine are tested on a throwaway database.

## Consequences

- Easier: the structure of the database is described in one place. Runtime table creation needs no deploy, and a snapshot can be exported and reviewed in git. The same planner can serve a dry run.
- Harder: the system must handle partial failures of DDL explicitly. Changes to the registry are as careful as changes to user data. The engine code for each dialect is a separate maintenance cost.
- Open:
  - How data of user-created tables is stored: as physical tables created by changesets, or as JSON in shared tables. This decision needs its own ADR before any user table is created in production.
  - Options specific to a column type (for example the maximum length of a string). Options are either a JSON column in `column_registry` validated by the type's Zod schema, or typed columns. Not decided.
  - Physical naming of user tables, and the list of reserved names that cannot be used.
  - Deletion policy for a user table that still holds records.
  - Whether the registry and bootstrap use English or Vietnamese descriptions.
  - Dynamic OpenAPI for generic routes.
