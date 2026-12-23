# ADR-0014: What table_registry records about a table

- Status: Accepted
- Date: 2026-12-23
- Implemented in: branch `feat/runtime-create-table`
- Amends: ADR-0010 (`table_registry.primary_column_id`), ADR-0011 (`table_registry.label`)

## Context

`table_registry` is the root description of every table. It lacked who created a table and when, and it pointed back into `column_registry` for the primary key, so the two tables referenced each other.

## Decision

A row of `table_registry` holds `id`, `name`, `display_name`, `description`, `is_system`, `is_singleton`, `is_hidden`, `sort`, `version`, `created_at`, `updated_at` and `created_by`. The primary key of every table is its column named `id`, whose type is that column's row in `column_registry`. `display_name` replaces `label`.

## Consequences

- Easier: one row says what a table is; the primary key needs no pointer.
- Harder: a table cannot have a primary key with another name.
- Open: `soft_delete_column_id` stays until the description of a column is decided. `is_singleton`, `is_hidden` and `sort` are stored but nothing acts on them yet.
