# ADR-0015: A framework-free core, and bootstrap instead of migrations

- Status: Accepted
- Date: 2026-12-24
- Implemented in: branch `feat/runtime-create-table`, step 1 of 4 (bootstrap)
- Amends: ADR-0007 and ADR-0012 (migrations create the system tables)

## Context

The system tables were defined twice: in migrations and in a JSON document that the bootstrap copied into the registry. The server is also moving from NestJS to Express 5.

## Decision

`src/core/bootstrap/bootstrap.json` is the only definition of the system tables. The bootstrap creates the tables and their registry rows from it; migrations are removed. The core is plain TypeScript, wired with `awilix`. NestJS is removed in later steps, in favour of Express 5 and `jose`.

## Consequences

- Easier: one definition; the core runs and is tested without a server.
- Harder: an existing database is not upgraded. A change to a system table needs a reset until the bootstrap can add what is missing.
- Open: upgrading a database that holds data; HTTP, authentication and permissions without NestJS.
