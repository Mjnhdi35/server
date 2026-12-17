# ADR-0005: Email normalization and uniqueness

- Status: Accepted
- Date: 2026-12-12
- Implemented in: [PR #11](https://github.com/Mjnhdi35/server/pull/11), merged as `3a90594`

## Context

`users.email` is the login identifier. The unique index on `email` is what stops two accounts from using the same address. MySQL's default collation for this database, `utf8mb4_0900_ai_ci`, compares strings case-insensitively and also ignores accents, so `Ana@Example.com` and `ana@example.com` clash in the unique index. But the stored value kept the caller's casing, which made the same address appear in two forms in responses, logs and any later lookup.

Relying on the collation alone also ties correctness to one database setting. A future collation change, a different database, or a comparison done in application code would silently change which addresses are treated as equal.

## Decision

1. The application trims and lowercases `email` before validation and before any database call. The stored and returned value is the canonical form.
2. The unique index on `email` stays on the `users` table and applies to soft-deleted rows as well. A soft-deleted account keeps its address reserved.
3. The database collation is not the definition of email equality. Canonical form is set by the application; the unique index only enforces it.

## Consequences

- Clients receive lowercase emails. Requests with other casing still succeed, so the request contract is unchanged.
- Rows stored before PR #11 keep their original casing. PR #11 does not rewrite them. A one-off normalization migration is still needed before any lookup that depends on lowercase values.
- Because the unique index covers soft-deleted rows, an address cannot be registered again after its account is soft-deleted. Allowing re-registration would need a generated column that is null for deleted rows, as a separate ADR.
- The collation still ignores accents, so two addresses that differ only by an accent clash in the unique index. This is accepted for now; changing it would be a separate decision.
