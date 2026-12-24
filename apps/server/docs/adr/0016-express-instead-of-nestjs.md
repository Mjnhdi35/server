# ADR-0016: Express 5 instead of NestJS

- Status: Accepted
- Date: 2026-12-24
- Implemented in: branch `feat/express-migration`, not yet committed
- Amends: ADR-0006 (the first-party `@nestjs/authentication` and `@nestjs/authorization` packages are replaced), ADR-0015 (step 2 of the move away from NestJS)

## Context

ADR-0015 wired the core with `awilix` and left NestJS for later. The HTTP layer, the guards, the validation pipe and the health checks still ran on NestJS, and two of its first-party packages held the authentication and the permission logic. Those packages added a dependency tree and a decorator model that the rest of the code does not use.

## Decision

The server is Express 5 with plain TypeScript, wired by `awilix` in `src/app/container.ts`:

- Routes are Express routers. Each handler is wrapped by `respond(status, handler)`, which writes the response envelope. The status is given per route: POST creates answer 201, everything else 200, as NestJS did.
- Validation is Zod, parsed in the handler through `parseRequest`. A failure answers 400 `VALIDATION_FAILED`, with the issues in `meta.details`.
- Errors go through one error handler, `classifyError`. An `HttpError` carries its status and code; a `BusinessError` keeps its catalog code.
- Authentication is a route middleware, `authenticate`, that accepts an access token of an active user. Only the routes that need it mount it, so the public routes need no `@Public()`.
- Access tokens are HS256 JWTs signed with `jose`. Refresh tokens are single use and stored hashed in Redis, with family revocation on reuse, as before.
- Passwords keep the stored format of `@nestjs/authentication` (`$scrypt$...`, NFKC-normalised), so existing hashes still verify.
- Rate limits are a small middleware over the same Redis script that `@nestjs/throttler` used. The sign-in limit is 5 per minute and blocks for 15 minutes; refresh and revoke allow 20 per minute; every other route shares a default of 100 per minute per client IP. The default is now counted per client across routes, not per route as before.
- `/health` is always 200. `/ready` answers 200 when the database and Redis respond, and 503 `SERVICE_UNAVAILABLE` otherwise.
- The runtime metadata dump (`src/introspection`) is removed. It read NestJS's dependency graph, which no longer exists. The route table is the list of routers in `src/main.ts`.

## Consequences

- Easier: the request path is plain functions and middleware; the same services are wired in one file.
- Harder: nothing enforces deny-by-default any more. A route that forgets `authenticate` is public. The route list in `src/main.ts` is the only place to check this.
- Changed: the default rate limit is per client across all routes; a 400 from malformed JSON now has code `BAD_REQUEST`.
- Kept: `reflect-metadata` and the decorator metadata flags in `tooling/tsconfig`, so runtime type metadata stays available. `src/main.ts` imports `reflect-metadata` first.
- No code imports the `@nestjs/*` packages or `rxjs` any more. They leave `package.json` with `pnpm remove`.
- Still open: the Nest CLI skills under `apps/server/.claude/skills` and `docs/engineering/skills.md` still describe NestJS.
- Removed for now: authentication (sign-up, sign-in, refresh, revoke, `/me`), users, roles, the table policy, the permission writers and the records API. Only `/health` and `/ready` are served. The database tables of the system stay as bootstrap defines them. Rebuild the removed parts on this layout before they return.
