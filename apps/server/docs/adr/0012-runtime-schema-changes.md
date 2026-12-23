# ADR-0012: The app changes the schema of user tables at runtime

- Status: Accepted (amends [ADR-0007](0007-table-registry-and-changesets.md), points 5, 6, 8, 11 and 13)
- Date: 2026-12-21
- Implemented in: partly, branch `feat/runtime-create-table`: creating a table (points 2 to 4)

## Context

The product is a headless backend whose administrators define their data model in an admin interface, as in Directus. Since the 2026-12-16 amendment of ADR-0007 only migrations create tables, so a new table needs a developer and a deploy. An admin interface cannot work that way.

MySQL commits implicitly on DDL: `CREATE TABLE` and `ALTER TABLE` cannot be rolled back together with the registry rows that describe them.

## Decision

1. **Ownership.** Migrations create and change the system tables only. The app creates and changes user tables at runtime.
2. **Who.** Only an administrator can change the schema. A table permission on a registry table is not enough. System tables cannot be changed through the API.
3. **Where.** Runtime DDL lives in the schema module (`src/schema/`) and runs inside a changeset, under the Redis registry lock. It uses Knex's schema builder, with names validated as identifiers. No other code changes the schema.
4. **Order of writes.** A changeset is logged as `pending`, the DDL runs, the registry rows are written from what the database reports, and the changeset is marked `applied`. When a step after the DDL fails, the engine reverses the DDL it just ran and marks the changeset `failed`. A changeset left `pending` shows that the process stopped in between.
5. **Destructive changes.** Deleting a registry row removes the description only; the table or column and its data stay. Dropping the physical table or column takes an explicit confirmation that repeats its name.

## Consequences

- Easier: a table or column is created from the API or the admin interface without a deploy.
- Harder: user tables are no longer described by files in git, so two environments can differ. The database user needs DDL privileges at runtime. A backup is the only way back after a confirmed drop.
- Open:
  - Moving a schema between environments (snapshot and apply).
  - The lock expires after 60 seconds, and an `ALTER TABLE` on a large table can take longer.
  - Reversing a change that cannot be reversed without loss.
