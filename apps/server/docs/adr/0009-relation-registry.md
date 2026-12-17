# ADR-0009: Relation registry

- Status: Accepted
- Date: 2026-12-16
- Implemented in: `feat/knex-migrations`, not yet in a pull request
- Amends: ADR-0007 (the reference on a column), ADR-0008 (point 15)

## Context

A relation between two tables is described today on the column that holds the foreign key: `column_registry.reference_table` and `reference_column`. That is enough for many-to-one, and `/api/:table` can read one level of it (`fields=author_id.name`). It cannot describe:

1. **One-to-many.** An `authors` record cannot list its `books`, because nothing on `authors` names the relation.
2. **Many-to-many.** A junction table (`book_tags`) is two many-to-one columns. Nothing says that `books` reaches `tags` through it.
3. **Nested reads past one level.** `fields=book_tags.tag_id.name` needs two levels.

Existing registry behaviour this builds on:

- Every registered table has an `id` primary key, `bigint` or `uuid` (ADR-0008). A foreign key always points to that `id`.
- Migrations create every table and every foreign key. A registry row only describes them (ADR-0007, amended).
- Registry writes go through the changeset engine, under the registry lock, with a `changeset_log` entry and a schema-cache reload through Redis.

How the two reference products do it:

- **Directus 11** stores one row per foreign key in `directus_relations`: `many_collection`, `many_field`, `one_collection`, `one_field` and `junction_field`.
  - The one-to-many side is an alias field: it exists in `directus_fields` but not in the database.
  - Many-to-many is a junction collection with two many-to-one relations.
  - Many-to-any uses `one_allowed_collections`.
- **Strapi 5** declares `relation: oneToOne | oneToMany | manyToOne | manyToMany | morph*` with `inversedBy` / `mappedBy` in the content type's `schema.json`. Strapi creates the join tables itself.

## Options considered

- **A. Keep the reference on the column and add alias columns to `column_registry`.** One table fewer. But one relation is then spread over two rows of two tables, and an alias row carries fields that no other column has.
- **B. A separate `relation_registry`, one row per foreign key (Directus).** One row holds both sides of a relation. Many-to-many needs no new concept. Chosen.
- **C. Relation types declared on the table, with join tables created by the app (Strapi).** Ruled out: the app never creates a table (ADR-0007).

## Decision

### The definition

1. A new system table, `relation_registry`, created by a Knex migration. One row describes one foreign key that a migration created:

   | Column        | Type                  | Meaning                                                                                    |
   | ------------- | --------------------- | ------------------------------------------------------------------------------------------ |
   | `id`          | bigint auto-increment | primary key                                                                                |
   | `many_table`  | varchar(64), required | the table that holds the foreign key                                                       |
   | `many_column` | varchar(64), required | the foreign key column                                                                     |
   | `one_table`   | varchar(64), required | the table it points to; the target column is always that table's `id`                      |
   | `one_alias`   | varchar(64), nullable | name of the one-to-many field on `one_table`; null means the relation is read one way only |

   Unique keys: `(many_table, many_column)` (a column holds at most one foreign key) and `(one_table, one_alias)`.

2. Tables and columns are named, not linked by id, as in Directus, so a row read through `/api` stays readable. Every `renameTable` and `renameColumn` operation of the changeset engine also renames them in `relation_registry`, as `renameTable` already does for `reference_table`.

3. A new migration moves every existing reference into `relation_registry`, with `one_alias` null, and then drops `reference_table` and `reference_column` from `column_registry`. Its `down` copies them back.

4. `system-tables.json` moves to `format: 2`.
   - `references` leaves the column objects.
   - A top-level `relations` array lists the relations of the system tables, with these aliases:
     - `column_registry.table_id` → `table_registry`, alias `columns`.
     - `user_roles.user_id` → `users`, alias `user_roles`.
     - `user_roles.role_id` → `roles`, alias `user_roles`.
     - `table_permissions.role_id` → `roles`, alias `permissions`.
   - The bootstrap registers `relation_registry` itself as an eighth system table.
   - The integration test that compares the document with the database also compares `relations` with the foreign keys in `information_schema.KEY_COLUMN_USAGE`.

### Kinds of relation

5. **Many-to-one:** one row. `fields=author_id.name` on `books` reads it, as today.
6. **One-to-many:** the same row with `one_alias` set.
   - `fields=books.title` on `authors` reads the records whose foreign key points to each author.
   - The alias is not a column. It cannot be filtered, sorted or written.
7. **One-to-one:** a many-to-one whose `many_column` is unique. The alias then returns one object or `null`, not a list.
8. **Many-to-many:** a junction table created by a migration, with two many-to-one relations, each with its own alias.
   - Example: `fields=book_tags.tag_id.name` on `books`.
   - The response contains the junction rows, as in Directus, so a junction column such as `position` stays readable.
   - The app does not hide the junction table.
9. **Not covered:** polymorphic relations (Directus many-to-any, Strapi `morph*`).

### Writing a relation row

10. Relation rows are written through `/api/relation_registry` by a `RelationRegistryWriter`, inside the changeset engine. A create is refused when:
    - `many_table` or `one_table` is not registered: `TABLE_NOT_FOUND` (404).
    - `many_column` is not a registered column of `many_table`, or is its `id`: `COLUMN_NOT_FOUND` (404).
    - `many_column` does not have the key type of `one_table` (`bigint` or `uuid`): `INVALID_RECORD` (422).
    - The database has no foreign key from `many_table.many_column` to `one_table.id`: a new code, `RELATION_NOT_IN_DATABASE` (422). This is the same rule as `TABLE_NOT_IN_DATABASE`.
    - `one_alias` is not a valid identifier, or matches a column of `one_table` or another alias on it: `INVALID_RECORD` (422) or `DUPLICATE_RECORD` (409).
    - `many_table` is a system table: `SYSTEM_TABLE` (403).
11. A user table may point to a system table (`posts.author_id` → `users`), and its relation may set an alias on the system table (`users.posts`). The alias adds a field that is read only, so the structure of the system table is unchanged.
12. Only `one_alias` can be updated. Any other change is a delete followed by a create. A delete removes the description only; the foreign key stays in the database.
13. Writes through `column_registry` no longer take `reference_table`. A foreign key column is registered as a plain column, then described by a relation row. This is the order of migration, then `table_registry`, then `column_registry` in the database workflow, with one step more.
14. Removing a registered column that a relation row names is refused as `TABLE_REFERENCED` (409), as removing a table that is referenced is today. `TABLE_REFERENCED` is now computed from `relation_registry`.

### Reading through relations

15. `fields` accepts paths through many-to-one columns and one-to-many aliases, up to **three levels** (`a.b.c.field`). A deeper path is refused as `INVALID_QUERY`.
16. `*` selects the columns of a table, without its aliases. An alias with no sub-field (`fields=books`) returns the ids of the related records.
17. Each relation on each level is read with one extra query, `WHERE <foreign key> IN (<ids of the level above>)`, instead of a join, so a parent row is never repeated.
18. A one-to-many list is ordered by `id` and returns at most 100 records per parent, the maximum size of a page. Choosing the limit and order per relation (Directus `deep`) is not covered.
19. Reading a related table needs `read` on it, at every level. Without it the whole query is refused as `FORBIDDEN` (403). This extends ADR-0008 point 15 from one level to every level.
20. Hidden columns stay hidden at every level.
21. Filtering and sorting on a related field (`filter[author_id.name]`) are not covered.

### Writing records

22. Records are written as today. A client writes the foreign key column, and writes the junction rows of a many-to-many itself. Nested writes through an alias (Directus `create` / `update` / `delete` on an O2M field) are not covered.
23. Deleting a record that a foreign key with `ON DELETE RESTRICT` still points to answers a new code, `RECORD_REFERENCED` (409), instead of a server error. Today the MySQL error `ER_ROW_IS_REFERENCED_2` is not mapped.

### Tests

24. Unit tests:
    - The relation writer's checks (point 10).
    - Path parsing in `fields`: depth, aliases, `*`.
    - The mapping of `ER_ROW_IS_REFERENCED_2`.
25. Integration tests on `registry_it`:
    - The migration up, down and up again, with existing references kept.
    - The foreign key check against `information_schema`.
    - Reads of each kind, through `/api`, against a migrated database.
26. One e2e test: a relation is created through `/api/relation_registry`, and `fields` then reads it.

## Consequences

- **Easier:**
  - One-to-many, one-to-one and many-to-many reads with no new physical concept: every relation is a foreign key that a migration created, described once.
  - Clients and a future admin UI can read the whole relation graph from one table.
- **Harder:**
  - Registering a table with a foreign key takes one write more.
  - The bootstrap document changes format.
  - Nested reads issue one query per relation per level, so a three-level path costs up to three extra queries per relation. The depth limit bounds this.
- **Not covered:** polymorphic relations, nested writes, filters and sorts on related fields, and a per-relation limit (`deep`).

### Decided by the author, to confirm

- Names, not ids, in `relation_registry` (point 2).
- Junction rows stay visible in many-to-many reads (point 8).
- Depth limit of three (point 15).
- `*` excludes aliases (point 16).
- At most 100 records per parent (point 18).
- An alias on a system table is allowed (point 11).
- `RECORD_REFERENCED` in this ADR (point 23).
