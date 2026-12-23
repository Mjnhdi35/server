# ADR-0013: The creator of a column chooses its database type

- Status: Accepted
- Date: 2026-12-23
- Implemented in: branch `feat/runtime-create-table`, for new tables only
- Amends: ADR-0011 (limits are read from the database and are not accepted as input)

## Context

ADR-0012 lets the app create tables. Someone must then say how long a string is, how precise a decimal is and which values an enum allows; there is no earlier migration to read them from.

## Decision

`POST /api/table_registry` accepts `max_length` on a string column (at most 255), `precision` and `scale` on a decimal column and `enum_values` on an enum column. The registry still stores what the database reports after the table is created.

## Consequences

- Easier: a table is defined completely in one request.
- Harder: an enum value cannot hold a quote or a backslash, because Knex writes enum values into the DDL without escaping them.
- Open: changing these options on an existing column.
