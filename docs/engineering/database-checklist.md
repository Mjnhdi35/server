# Database review checklist

Use this for any pull request that touches `src/**/*.entity.ts`, `src/database/` or a query. The migration commands and the rule against editing applied migrations are in `.claude/rules/database.md` and are not repeated here.

- [ ] The migration was generated, not written by hand, and it changes only the tables this change is about.
- [ ] Primary keys of `users` are `binary(16)` UUIDv7, stored through `uuidBinaryTransformer`.
- [ ] Timestamps are `datetime(6)` and written in UTC. Nothing depends on the server time zone being set by a single environment.
- [ ] Natural keys that must be unique have a unique index, and the code does not rely only on a pre-check.
- [ ] Soft-deleted rows are excluded by TypeORM's default queries. A query that must include them says so explicitly.
- [ ] A new index comes with `EXPLAIN ANALYZE` output on realistic row counts. Estimated plans alone are not enough.
- [ ] A new `WHERE`, `ORDER BY` or pagination query matches an existing index, or the PR explains why none is needed.
- [ ] Pagination uses a keyset on an indexed column, not `OFFSET`.
- [ ] Transactions are short and do not wait for network calls.
- [ ] The migration was applied and reverted once on the throwaway database.
- [ ] A migration that drops or recreates a column or table says so in the PR, and names the data loss. Such a migration is not run on any database that holds data to keep without a backup and a reviewed plan.
