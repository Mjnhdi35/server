# ADR-0006: Authentication, RBAC and Redis

- Status: Accepted
- Date: 2026-12-12
- Implemented in: not yet

## Context

The API has no authentication. `POST /users` creates accounts without a password, and any caller can use it. Accounts need sign-in, short-lived access tokens with revocable refresh tokens, and permissions that administrators can change without a deploy.

Three choices shape the design:

- Which packages do the auth work. The NestJS first-party packages `@nestjs/authentication` and `@nestjs/authorization` cover password hashing, bearer tokens with refresh rotation, the global guard and deny-by-default policies. Building these from Passport, bcrypt and hand-written guards would duplicate them.
- Where permissions are defined. Hard-coded role checks such as `if (role === 'admin')` require a code change and deploy for every new role or permission. Permissions must be data.
- Where short-lived state lives. Refresh tokens must be revocable at once, and permission lookups run on every request. Both need a store that is fast and shared between instances. MySQL works but adds a write per refresh and a read per request.

## Decision

1. Authentication uses `@nestjs/authentication`. Passwords are hashed with its `PasswordHasher` (scrypt). Access tokens are HS256 JWTs signed with `JWT_SECRET`, which must be at least 32 bytes. Refresh tokens rotate on use, and reuse revokes the whole family.
2. Authorization uses `@nestjs/authorization`. Routes declare the permission they need. No code checks a role name.
3. Roles, permissions and their mapping are rows in MySQL (`roles`, `permissions`, `role_permissions`, `user_roles`). Permission names are constants in code. The mapping is data.
4. Permissions are resolved per request from Redis, with MySQL as the source of truth. A change to a role or a user's roles invalidates the cached entries of the affected users. Permissions are not copied into token claims, so a change takes effect at the next request.
5. Refresh tokens and session state are stored in Redis, with a TTL matching their lifetime. Redis is required in every environment that runs the app. The app fails to start without `REDIS_URL`.
6. The `/ready` endpoint checks Redis as well as MySQL.
7. Sign-in and token endpoints are rate limited per IP with `@nestjs/throttler`, backed by Redis.

## Consequences

- Easier: adding a role or a permission is a data change, with no deploy. Access tokens need no database read beyond the user lookup. Refresh revocation is immediate.
- Harder: Redis is now a dependency for authentication. If it is down, sign-in and refresh fail, and `/ready` reports it. Permission changes must invalidate the cache correctly, which is a place for bugs and needs tests.
- Still open:
  - Whether accounts are self-service sign-up or created by administrators. This decides whether `POST /users` stays.
  - Redis client: `ioredis` is the planned choice. The decision is recorded in the dependency commit.
  - Whether `@nestjs/jwt` is needed. It is only needed if a secret is fixed by an outside system. The default plan uses the package's own access-token support.
  - Password length and strength rules.
