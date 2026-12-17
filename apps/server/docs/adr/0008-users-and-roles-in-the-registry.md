# ADR-0008: Users, roles and permissions in the registry

- Status: Accepted
- Date: 2026-12-16
- Amends: ADR-0006 (points 2, 3, 4 and 8), ADR-0007 (points 11 and 13)

## Context

Users, roles and permissions are managed today by their own controllers (`/users`, `/roles`, `/users/:userId/roles`) on TypeORM entities. Every other table is managed through `/api/:table` (ADR-0007). The product goal is the Directus model: one API manages every table, the system tables included, and access to each table is data.

Directus keeps users, roles, policies and permissions as system collections (`directus_users`, `directus_roles`, `directus_policies`, `directus_permissions`). It still keeps dedicated endpoints for actions that a plain row write cannot do safely, such as signing in, inviting or setting up 2FA. Directus does not support composite primary keys.

The registry cannot describe the auth tables today:

1. `users` and `roles` have a `binary(16)` UUIDv7 primary key. The registry and `/api/:table` assume a `bigint` auto-increment `id`.
2. `user_roles` and `role_permissions` have composite primary keys and no `id`.
3. The registry has no `uuid` or `datetime` column type, and nothing keeps `passwordHash` out of a response or a write.
4. The auth columns are camelCase (`passwordHash`, `createdAt`, `userId`). Registry names are snake_case.
5. Permissions are global names (`users:read`, `records:write`), not per table.

## Decision

### Goal and scope

1. Users, roles, role assignments and table permissions are managed only through `/api/:table`. `/auth/sign-up`, `/auth/sign-in`, `/auth/token/refresh`, `/auth/token/revoke` and `GET /me` stay as they are: they are actions, not row writes. Sign-up still gives the `member` role.
2. `/users`, `/roles` and `/users/:userId/roles` are removed. Their behaviour moves to `/api/users`, `/api/roles` and `/api/user_roles`.

### Registry extensions

3. **Primary key type per table.** A table's `id` column is either `bigint` auto-increment (as today) or `uuid`. For a `uuid` key the app generates a UUIDv7 on insert. A record id in a URL is parsed by the key type of its table. Cursor pagination orders by `id` for both types, because UUIDv7 sorts by creation time.
4. **New column types.** `uuid`: stored as `binary(16)`, sent and returned as the canonical text form. `datetime`: stored as `datetime(6)` in UTC, sent and returned as an ISO 8601 string.
5. **New column flags** in `column_registry`:
   - `is_hidden`: never returned and never accepted by `/api`. Used for `password_hash`.
   - `is_readonly`: returned but never accepted by `/api`. Used for `created_at`, `updated_at`, `deleted_at`.
   - A hidden column cannot be named in `fields`, `filter` or `sort` either; the query is refused as `INVALID_QUERY`.
   - A reference column has the type of the key it points to: `bigint` for a `bigint` key, `uuid` for a `uuid` key.
6. **Who may change rows of a system table.** `is_system` keeps meaning "its structure cannot be changed through the registry". Whether its rows can be written depends only on whether a writer exists for it (point 12) and on permissions. A system table without a writer answers `SYSTEM_TABLE` (403) to a write.

### Schema changes (new Knex migrations; applied migrations are not edited)

7. Rename the auth columns to snake_case: `password_hash`, `created_at`, `updated_at`, `deleted_at`, `user_id`, `role_id`.
8. `user_roles` gets an `id` `bigint` auto-increment primary key. `(user_id, role_id)` becomes a unique key. Existing rows are kept.
9. `roles` gets `is_admin boolean not null default false`. An admin role passes every permission check, so a table registered later is reachable by admins without new rows. This is Directus' admin access.
10. New system table `table_permissions`: `id` bigint auto-increment, `role_id` uuid referencing `roles.id` on delete cascade, `table_name` varchar(64), `action` varchar(16) (`read`, `create`, `update`, `delete`), unique on `(role_id, table_name, action)`. It replaces `permissions` and `role_permissions`, which the same migration drops.
11. The migration converts the seeded data:
    - `admin` gets `is_admin = true`.
    - `member` (the role that sign-up gives) gets `read` on `users`, which is what `users:read` allowed.
    - Custom roles in an existing database get rows that match their old permission names, mapped as in point 14.
    - `down` recreates `permissions` and `role_permissions` with the seven names and the default mapping (admin all, member `users:read`). Custom mappings are not restored.

### Writers (the Strategy from the refactor)

12. Each auth table has a `TableWriter` with its own Zod schema:
    - `UserWriter`: `email` (trimmed and lowercased, ADR-0005), optional `password` (hashed with `PasswordHasher`, stored in `password_hash`). A duplicate email answers `DUPLICATE_RECORD` (409). Creating a user gives no role, as `POST /users` did. `DELETE` removes the row; its `user_roles` rows cascade.
    - `RoleWriter`: `name` (2 to 64 lowercase letters, digits or hyphens, as today), `is_admin`.
    - `UserRoleWriter`: create and delete only. An update answers `ROW_NOT_UPDATABLE` (422).
    - `TablePermissionWriter`: `role_id`, `table_name` (must be registered), `action`. Create and delete only.
    - Every write that changes who holds what invalidates the permission cache of the users concerned, as `RolesService` does today.
    - A write that would leave no user holding an admin role is refused as `LAST_ADMIN` (409): deleting that user, deleting that `user_roles` row, or setting `is_admin` to false on that role. Without it, one request could lock every admin out (decided by the implementer, not yet confirmed).

### Access check

13. `@Can(HasPermission, ...)` with global names is replaced on `/api/:table` by one policy that asks: may this user do `action` on `table`? The action comes from the HTTP method: `GET` read, `POST` create, `PATCH` update, `DELETE` delete. A user may if one of their roles is an admin role, or has a `table_permissions` row for that table and action.
14. The old names map to rows:
    - `users:read` → `users` read; `users:write` → `users` create, update, delete.
    - `roles:manage` → `roles`, `user_roles`, `table_permissions`: all four actions.
    - `schema:read` / `schema:write` → `table_registry` and `column_registry`: read / create, update, delete.
    - `records:read` / `records:write` → no direct mapping; a role gets rows per table.
15. Reading a referenced record through `fields` (for example `fields=role_id.name` on `user_roles`) needs `read` on the referenced table too; without it the query is refused as `FORBIDDEN` (403).
16. The resolved access of a user (admin flag and `table:action` pairs) is cached in Redis for 60 seconds under `perm:{userId}`, as today.
17. `changeset_log` is readable by admins only; no role gets a row for it in the seed.

### Data access

18. The auth code (`UsersService`, `JwtAuth`, the permission lookup) reads and writes through Knex. TypeORM is no longer used by the app.
19. Sign-in, refresh and `JwtAuth` ignore a user whose `deleted_at` is set, as TypeORM's soft-delete column did.
20. The `typeorm` and `@nestjs/typeorm` packages, `db:schema:log` and the entity files are removed (approved 2026-12-16). The health check, `db:seed:admin` and the runtime metadata dump use Knex.

### Bootstrap

21. `system-tables.json` describes `users`, `roles`, `user_roles` and `table_permissions` as system tables, with the flags of point 5. The bootstrap registers them like the registry tables.

### Tests

22. Unit tests cover each writer, the key types, the two flags and the access policy. Integration tests on `registry_it` cover the migrations (up, down, up), the permission conversion and `/api` writes on the auth tables. The e2e tests of `/users`, `/roles` and permissions move to `/api/users`, `/api/roles`, `/api/user_roles` and `/api/table_permissions`, and keep their assertions on status codes and rate limits.

## Consequences

- Easier: one API and one permission model for every table. A new table is reachable by admins at once and by other roles after one `table_permissions` row. The auth code and the records code use one query layer.
- Harder: the registry grows two column types, a key type and two flags, and every reader and writer must respect the flags. The migration that converts permissions must be correct for databases that already have custom roles. Clients of `/users` and `/roles` must move to `/api/...`.
- Not covered: permissions per field and per row (Directus filter rules), invites, password reset, 2FA, static tokens. They can be added to `table_permissions` and to the dedicated auth endpoints later.
