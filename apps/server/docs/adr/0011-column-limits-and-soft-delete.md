# ADR-0011: Column limits from the database, formats and soft delete

- Status: Accepted
- Date: 2026-12-17
- Amends: ADR-0010 (`table_registry`, `column_registry`), ADR-0008 (deleting users)

## Context

Tables are registered at runtime from an admin UI. Registering a `products` table on the test database showed that the registry did not know enough about each column to protect the app:

| Request                                                          | Result before this ADR                          |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| `price = "abc"` on a `decimal(12,2)` column                      | 500: MySQL refused the value                    |
| `price = "1.239"`                                                | 201: MySQL rounded it to 1.24 without a word    |
| `sku` of 100 characters on a `varchar(64)` column                | 500: MySQL refused the value                    |
| `status = "banana"`                                              | 201: stored                                     |
| A `NOT NULL` column without a default, registered as optional    | 500 on every create that leaves it out          |
| A column registered with a type that does not match the database | Registered; then every read of the table fails  |
| `GET /api/users`                                                 | Lists users whose `deleted_at` is set           |
| `DELETE /api/users/:id`                                          | Deletes the row instead of setting `deleted_at` |

The admin UI must not be able to put the app in a state where requests fail with 500.

## Decision

1. **The database is the source of a column's limits.** When a table or a column is registered, the app reads `information_schema.COLUMNS` and stores what it needs in `column_registry`. The client never sends these values; the create and update schemas reject them.

   | Column              | Read from                                       | Used for                                     |
   | ------------------- | ----------------------------------------------- | -------------------------------------------- |
   | `max_length`        | `CHARACTER_MAXIMUM_LENGTH` of a `string` column | A longer value is refused with 422           |
   | `numeric_precision` | `NUMERIC_PRECISION` of a `decimal` column       | Too many digits are refused with 422         |
   | `numeric_scale`     | `NUMERIC_SCALE` of a `decimal` column           | Too many decimals are refused with 422       |
   | `enum_values`       | The list in `COLUMN_TYPE` of an `enum` column   | A value outside the list is refused with 422 |

2. **Registration checks the column against the database** and answers 422 when:
   - the logical type does not fit the database type (`COLUMN_TYPE_MISMATCH`);
   - the column is `NOT NULL`, has no default and is not `is_required` (`COLUMN_MUST_BE_REQUIRED`);
   - the columns of a `unique_key` do not form a unique index (`UNIQUE_KEY_NOT_IN_DATABASE`).

3. **Two new logical types**: `decimal`, sent and returned as a decimal string so no precision is lost, and `enum`. The list of types stays in code (`COLUMN_TYPES`). The UI chooses from it; it cannot add a type, because a type is code that reads and writes values.

4. **`column_registry.format`** names a rule applied to a `string` value before it is stored. The only format is `email`: trimmed, lower-cased and checked. `users.email` uses it.

5. **`label`** on `table_registry` and `column_registry` is the name the UI shows. It changes nothing else.

6. **`table_registry.soft_delete_column_id`** names a nullable, read-only `datetime` column of the same table (composite foreign key, like `primary_column_id`). When it is set, reads skip rows where it is not null, updates do not touch them, and `DELETE` sets it to the current time. `users.deleted_at` is that column for `users`. A column that is the soft-delete column cannot be unregistered.

7. **MySQL value errors become 422 `INVALID_RECORD`**, with a message that names no database detail: data too long, wrong value, out of range, no default, null in a `NOT NULL` column, and a failed `CHECK`. A business rule such as `stock >= 0` is a `CHECK` in the table's migration.

8. **What the UI may change**: `label`, `description` and `format` of a user table or column, and the soft-delete column of a user table. System tables (`is_system`) stay closed, as before.

### Options considered

- **Store the limits as values the client sends.** Rejected: the registry could then disagree with the database, which is the failure this ADR fixes.
- **Read the limits on every request.** Rejected: one `information_schema` query per request, for values that only a migration changes.
- **A `column_options` table for enum values.** Rejected: the list is one fact read whole; a JSON array in `enum_values` is enough.
- **A `has_default` column.** Not added: the default only matters for the check in point 2, which runs when the column is registered.

## Consequences

- The stored limits are a snapshot. When a migration changes a registered column, unregister and register it again until phase 1 syncs the registry.
- A soft-deleted user keeps their unique email, so the same email cannot sign up again.
- Values that MySQL silently rounded or truncated before are now refused.

## Tests

- Unit: the type and limit checks of the column planner, decimal and enum values, the email format.
- Integration: registering a column with a wrong type, a missing `is_required` and a unique key without an index; soft delete on a user table and on `users`; the migration up and down.
