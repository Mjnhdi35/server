# AGENTS.md

## HTTP layer

This app runs on Express 5 with plain TypeScript, not NestJS (ADR-0016). The core in `src/core/` and the services have no framework imports.

- `src/main.ts` builds the container, the routers and the server. Every route is listed there: a route that is not in one of those routers does not exist.
- Routers live beside their feature: `src/health/health.routes.ts` is the only one for now. Authentication, users, roles, table policy and the records API were removed until they are rebuilt on this layout.
- A handler returns its result; `respond(status, handler)` writes the response envelope with that status. Use 201 for creates, 200 otherwise.
- Validate every request body, parameter and query with Zod through `parseRequest(schema, value)`. Do not add `class-validator`.
- Report errors with `httpErrors` from `src/common/errors/http-error.ts`, or with a `BusinessError` for a code in the catalog. Do not send internal messages to clients.
- Routes that need a signed-in user must mount an authentication middleware before their handler. None exists yet. Every route in the route list is public, so check the list when you add one.
- Dependencies are wired in `src/app/container.ts` with `awilix`: add a resolver there and read it from the cradle.
- Node.js 26 only. Relative imports end in `.js`. Use `import.meta.dirname`, not `__dirname`.

## Tests

- Unit tests sit beside the code as `*.spec.ts` and run with Vitest; mocks are `vi.fn()`.
- Test a handler's behaviour through `createHttpApp` with supertest, as `src/http/app.spec.ts` does.
- End-to-end tests (`test/*.e2e-spec.ts`) need the local Redis and database. Keep them to HTTP wiring and error mapping.

## Skills and repository rules

- When an external skill conflicts with this file, `.claude/rules/` or `docs/`, the repository wins.
- Do not write specs or plans under `docs/superpowers/`. Record architecture decisions in an ADR under `docs/adr/`. Plans are not committed.
- Do not spawn subagents unless the user asks for them by name.
- Do not merge, push, tag or open a pull request unless the current request asks for it.

## Production telemetry

Observe is set up for NestJS apps only, so it is not connected to this server. Telemetry needs a decision of its own before it is added.
