# ADR-0010: A normalized registry in three tables

- Status: Accepted
- Date: 2026-12-17
- Amends: ADR-0007 (registry tables), ADR-0008 (`table_permissions`). Replaces the `relation_registry` table of ADR-0009; its rules for reading and writing relations stay.

## Context

The registry describes every table the platform serves: what Node.js validates, reads and writes, and what the SQL database holds. Checked against the normal forms, the current tables store some facts twice, store some by name instead of by key, and cannot store others:

| #   | Where                            | Problem                                                                   | What it causes today                                                                       |
| --- | -------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | `column_registry.is_primary_key` | The primary key is a fact about the table, stored on every column.        | Nothing stops two columns of one table from both being the primary key.                    |
| 2   | `column_registry.is_unique`      | Uniqueness can span columns; a flag cannot say which columns go together. | The unique pair `user_roles(user_id, role_id)` lives only in `system-tables.json`.         |
| 3   | `relation_registry` (by name)    | References tables and columns by name, without foreign keys.              | A rename must update every copy by hand in `changeset-engine.ts`. A missed copy is silent. |
| 4   | `relation_registry.one_alias`    | Columns and aliases share one namespace per table, but sit in two tables. | "An alias may not reuse a column name" is checked only in code.                            |
| 5   | `table_permissions.table_name`   | References a table by name, without a foreign key.                        | Unregistering or renaming a table leaves orphan permissions.                               |

The fix must not add tables that hold no facts of their own: no one-to-one side tables and no junction tables for what a column can say.

## Options considered

1. **Many narrow tables**: a table per concept (fields, columns, unique constraints and their members, relations, changeset steps). Fully normalized, but four of the new tables are one-to-one extensions or junctions, and every read joins them back together. Rejected.
2. **Introspection only**: read keys, uniqueness and foreign keys from `information_schema` and store none of them. Tied to MySQL, and aliases, hidden and readonly flags have no place there. Rejected.
3. **Three registry tables, every fact once** (chosen). A field is a row of `column_registry`. A relation is the foreign key column itself; an alias is a field that points to it. The primary key and unique sets are columns that reference rows or group them.

## Decision

### Tables

The registry is three tables. With `table_permissions` and the auth tables, the system has seven.

```
table_registry
  id                 bigint unsigned PK, auto increment
  name               varchar(255) UQ
  description        varchar(255) NULL
  is_system          bool
  version            int                       bumped by every change
  primary_column_id  bigint unsigned NULL      FK (id, primary_column_id) → column_registry (table_id, id)

column_registry                                 one row per field: a column or an alias
  id                    bigint unsigned PK, auto increment
  table_id              FK → table_registry, ON DELETE CASCADE
  name                  varchar(255)            UQ (table_id, name): columns and aliases share it
  kind                  'column' | 'alias'
  column_type           string|text|integer|bigint|boolean|uuid|datetime, NULL for an alias
  is_required, is_auto_increment, is_hidden, is_readonly   bool
  unique_key            varchar(64) NULL        columns of one table with the same key form one unique set
  references_table_id   FK → table_registry, RESTRICT, NULL     set on a foreign key column
  on_delete             'restrict' | 'cascade' | 'set_null', NULL
  inverse_of_column_id  FK → column_registry, RESTRICT, NULL, UQ    set on an alias
  position              int                     UQ (table_id, position)
  UQ (table_id, id), UQ (id, references_table_id)
  FK (inverse_of_column_id, table_id) → column_registry (id, references_table_id)

changeset_log                                    unchanged
  id, name UQ, operations (JSON text)

table_permissions
  id, role_id FK → roles CASCADE, table_id FK → table_registry CASCADE,
  action 'read' | 'create' | 'update' | 'delete', UQ (role_id, table_id, action)

users, roles, user_roles                         unchanged
```

How each problem is solved:

1. `primary_column_id` holds the primary key once. The composite foreign key makes it a column of the same table.
2. `unique_key` groups the columns of one unique set. A single-column unique column has a key of its own. A column belongs to at most one set; a second set over the same column has no use today.
3. A relation is `references_table_id` and `on_delete` on the foreign key column. Renaming a table or a column changes one row. `RESTRICT` stops the registry from unregistering a table that another table references.
4. An alias is a row of `column_registry` with `kind = 'alias'`, so the unique `(table_id, name)` covers columns and aliases together. The composite foreign key on `inverse_of_column_id` puts the alias on the table the relation points to. `UQ (inverse_of_column_id)` allows one alias per relation.
5. `table_permissions.table_id` follows the table through a rename, and the permissions go when the table is unregistered.

### Kept as they are

- `changeset_log.operations` stays one JSON document. A changeset is written once in a transaction and never queried inside, so it is one value. The columns that roadmap phase 1 needs (source, checksum, progress, times) are added by that phase, when code uses them.
- `version` stays: the changeset engine bumps it on every change.
- `user_roles` stays. A user holds several roles; that is a fact, not a helper table.

### Rules the database enforces

- One primary key per table, in the same table.
- Unique field names per table, across columns and aliases.
- An alias sits on the referenced table, and a relation has at most one alias.
- No table can be unregistered while another table references it, and no foreign key column can be removed while an alias points to it.
- Permissions follow their table.
- `kind`, `column_type`, `on_delete` and `action` take only their listed values (`CHECK ... IN`, written with Knex's `checkIn`).

### Rules the changeset engine checks

These rules span columns or rows. Writing them as `CHECK` would need SQL text in a migration, which `.claude/rules/database.md` does not allow, so the code checks them before it writes and tests cover them:

- A column has a `column_type`; an alias has none and has `inverse_of_column_id`.
- `references_table_id` and `on_delete` are both set or both null, and only on a column.
- `on_delete = 'set_null'` only on a column that is not required.
- A foreign key column has the type of the primary key it references.
- The primary key column is required and of type `bigint` or `uuid`.

### Writing relations through the API

`/api/relation_registry` is removed. Relations are written through `column_registry`:

| Change            | Request                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| Add a relation    | `PATCH /api/column_registry/:id` with `{ "references_table_id": "<table id>" }`                    |
| Remove a relation | `PATCH /api/column_registry/:id` with `{ "references_table_id": null }`                            |
| Add an alias      | `POST /api/column_registry` with `{ "table_id", "name", "kind": "alias", "inverse_of_column_id" }` |
| Rename an alias   | `PATCH /api/column_registry/:id` with `{ "name" }`                                                 |
| Remove an alias   | `DELETE /api/column_registry/:id`                                                                  |

`on_delete` is not sent. When a relation is added, the service reads the rule of the foreign key that the migration created (`information_schema.REFERENTIAL_CONSTRAINTS.DELETE_RULE`; `NO ACTION` is stored as `restrict`), and refuses the relation if no such key exists. Columns take `unique_key` in place of `is_unique`. `table_permissions` takes `table_id` in place of `table_name`.

### Reading

The schema store builds the same in-memory model as before. A column is primary when the table's `primary_column_id` points to it. Each foreign key column, with the alias that points to it, becomes one relation; the relation's id is the id of its foreign key column. The query layer reads a one-to-many alias as a single record when the foreign key column is the only column of its unique set.

### Migration `20261217000100-normalize-registry`

`up`:

1. Adds the new columns as nullable.
2. Rewrites the registry rows that describe `table_registry`, `column_registry` and `table_permissions` as `system-tables.json` lists them, and unregisters `relation_registry`.
3. Fills `primary_column_id` from `is_primary_key`, and `unique_key` from `is_unique` (the column's own name), plus the pair `user_roles(user_id, role_id)`.
4. Moves each row of `relation_registry` onto its foreign key column. `on_delete` comes from the database's foreign key. An alias becomes a field after the table's last field.
5. Sets `table_permissions.table_id` from `table_name`. A permission on a system table that the bootstrap has not registered yet (a new database) registers that table with no columns; the bootstrap adds them. A permission on `relation_registry` is dropped. Any other unregistered name stops the migration with the list of rows.
6. Drops `is_unique`, `is_primary_key`, `table_name` and `relation_registry`, and adds the keys and checks.

`down` restores the old tables and rows. It refuses when a unique set spans more than one column of a user table, because the old flag cannot hold that.

`system-tables.json` moves to format 3: `uniqueKey` in place of `isUnique` and `uniqueConstraints`, and an `onDelete` on every relation.

### Tests

- Migration (integration): `up` on a database with user tables, relations, aliases and permissions keeps every fact; `down` restores the old rows; a permission on an unknown table stops `up`.
- Database rules (integration): a primary key column of another table, an alias with a column's name, an alias on the wrong table, unregistering a referenced table, an orphan permission and an unknown field kind are each refused by MySQL.
- Engine rules (unit): each rule in the list above.
- API (integration and e2e): adding and removing a relation and an alias through `column_registry`, and permissions by `table_id`.

## Consequences

- The registry has three tables instead of four. No table holds only a link or a one-to-one extension.
- A rename touches one row. The database checks integrity, not code that copies names.
- `/api/relation_registry` and the `is_unique` and `table_name` fields go away; clients move to the requests above.
- A column cannot belong to two unique sets. If that is ever needed, a unique set becomes a table of its own then. `column_registry` itself already has one such case: its unique `(table_id, position)` is not described, because `table_id` belongs to `(table_id, name)`. The index exists in MySQL; only the registry does not list it.
- On a new database, the migration registers `users` without columns, because the seeded `member` role holds a permission on it; the bootstrap adds the columns.
- Permission caches in Redis hold table names for up to 60 seconds. After a table is renamed, a permission under the old name stays in the cache until it expires.
