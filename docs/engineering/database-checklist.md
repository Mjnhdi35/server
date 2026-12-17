# Database review checklist

Use this for any pull request that touches `src/database/`, `src/registry/bootstrap/` or a query. The migration commands and the rule against editing applied migrations are in `.claude/rules/database.md` and are not repeated here.

- [ ] The migration uses Knex's schema and query builders, with no SQL strings, and it changes only the tables this change is about.
- [ ] Primary keys of `users` are `binary(16)` UUIDv7, stored through `uuidBinaryTransformer`.
- [ ] Timestamps are `datetime(6)` and written in UTC. Nothing depends on the server time zone being set by a single environment.
- [ ] Natural keys that must be unique have a unique index, and the code does not rely only on a pre-check.
- [ ] A query on `users` that serves sign-in excludes rows whose `deleted_at` is set (ADR-0008, point 19).
- [ ] A new index comes with `EXPLAIN ANALYZE` output on realistic row counts. Estimated plans alone are not enough.
- [ ] A new `WHERE`, `ORDER BY` or pagination query matches an existing index, or the PR explains why none is needed.
- [ ] Pagination uses a keyset on an indexed column, not `OFFSET`.
- [ ] Transactions are short and do not wait for network calls.
- [ ] The migration was applied and reverted once on the throwaway database.
- [ ] A migration that drops or recreates a column or table says so in the PR, and names the data loss. Such a migration is not run on any database that holds data to keep without a backup and a reviewed plan.
