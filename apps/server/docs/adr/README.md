# Architecture Decision Records

An ADR records one decision that is hard to reverse or that a future change would need to know about: a data model choice, a security policy, a runtime or tooling choice.

## When to write one

- The decision changes a contract (API shape, database schema, error format) or a policy (security, data retention).
- Two reasonable options existed and the choice is not obvious from the code.
- Skip ADRs for routine implementation details that the code and tests already show.

## File and numbering

- Path: `docs/adr/NNNN-short-kebab-title.md`, with `NNNN` the next free four-digit number.
- Never renumber or rewrite an accepted ADR. To change a decision, write a new ADR and mark the old one `Superseded by ADR-NNNN`.

## Template

```markdown
# ADR-NNNN: Title

- Status: Proposed | Accepted | Superseded by ADR-NNNN
- Date: YYYY-MM-DD
- Implemented in: PR link, or "not yet"

## Context

What forces the decision.

## Decision

What was decided, in one or two sentences.

## Consequences

What becomes easier, what becomes harder, and what is still open.
```

## Statuses

- **Proposed**: under discussion; not yet approved. Code must not depend on it.
- **Accepted**: approved. Its status says whether it is implemented, and where.
- **Superseded**: replaced by a later ADR, which is linked.

## Index

| ADR                                                | Title                                                      | Status                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [0005](0005-email-normalization-and-uniqueness.md) | Email normalization and uniqueness                         | Accepted, implemented in PR #11                                                                            |
| [0006](0006-authentication-and-rbac.md)            | Authentication, RBAC and Redis                             | Accepted, implemented on `feat/auth-rbac`                                                                  |
| [0007](0007-table-registry-and-changesets.md)      | Table registry, bootstrap and changesets                   | Accepted, implemented; amended 2026-12-16: migrations create every table, the registry only describes them |
| [0008](0008-users-and-roles-in-the-registry.md)    | Users, roles and permissions in the registry               | Accepted, implemented on `feat/knex-migrations`                                                            |
| [0009](0009-relation-registry.md)                  | Relation registry                                          | Accepted; its table replaced by ADR-0010                                                                   |
| [0010](0010-normalized-metadata-registry.md)       | A normalized registry in three tables                      | Accepted, implemented on `feat/knex-migrations`                                                            |
| [0011](0011-column-limits-and-soft-delete.md)      | Column limits from the database, formats and soft delete   | Accepted, implemented on `feat/knex-migrations`                                                            |
| [0012](0012-runtime-schema-changes.md)             | The app changes the schema of user tables at runtime       | Accepted, partly implemented: creating a table                                                             |
| [0013](0013-column-options-at-table-creation.md)   | The creator of a column chooses its database type          | Accepted, implemented for new tables                                                                       |
| [0014](0014-table-description.md)                  | What table_registry records about a table                  | Accepted, implemented                                                                                      |
| [0015](0015-framework-free-core.md)                | A framework-free core, and bootstrap instead of migrations | Accepted, partly implemented                                                                               |
| [0016](0016-express-instead-of-nestjs.md)                | Express 5 instead of NestJS                                | Accepted, implemented on `feat/express-migration` (not yet committed)                                     |

ADRs 0001 to 0004 do not exist in this repository. Numbers below 0005 were used in earlier planning, not written down, so the sequence starts at 0005.
