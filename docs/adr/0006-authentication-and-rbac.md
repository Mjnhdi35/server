# ADR-0006: Authentication, RBAC and Redis

- Status: Accepted (amended 2026-12-16 by [ADR-0008](0008-users-and-roles-in-the-registry.md): users, roles and permissions are managed through `/api`, and access is checked per table and action, points 2, 3, 4 and 8)
- Date: 2026-12-12
- Implemented in: branch `feat/auth-rbac` (not merged, no pull request yet)

## Context

The API has no authentication. `POST /users` creates accounts without a password, and any caller can use it. Accounts need sign-in, short-lived access tokens with revocable refresh tokens, and permissions that administrators can change without a deploy.

Three choices shape the design:

- Which packages do the auth work. The NestJS first-party packages `@nestjs/authentication` and `@nestjs/authorization` cover password hashing, bearer tokens with refresh rotation, the global guard and deny-by-default policies. Building these from Passport, bcrypt and hand-written guards would duplicate them.
- Where permissions are defined. Hard-coded role checks such as `if (role === 'admin')` require a code change and deploy for every new role or permission. Permissions must be data.
- Where short-lived state lives. Refresh tokens must be revocable at once, and permission lookups run on every request. Both need a store that is fast and shared between instances. MySQL works but adds a write per refresh and a read per request.

## Decision

1. Authentication uses `@nestjs/authentication`. Passwords are hashed with its `PasswordHasher` (scrypt). Access tokens are HS256 JWTs signed with `JWT_SECRET`, which must be at least 32 bytes. Refresh tokens rotate on use, and reuse revokes the whole family.
2. Authorization uses `@nestjs/authorization`. Routes declare the permission they need with `@Can(HasPermission, 'has', () => ['users:read'])`. The guard denies any handler that declares no check. No code checks a role name.
3. Roles, permissions and their mapping are rows in MySQL (`roles`, `permissions`, `role_permissions`, `user_roles`). Permission names are constants in code. The mapping is data.
4. Permissions are resolved per request from Redis (`perm:{userId}`, 60 seconds), with MySQL as the source of truth. A change to a role's permissions invalidates every user who holds the role; a change to a user's roles invalidates that user. Permissions are not copied into token claims.
5. Refresh tokens are stored in Redis. A token lives 14 days, and a sign-in family lives at most 30 days however often it rotates. Spending a token is one atomic script. Redis is required in every environment that runs the app. The app fails to start without `REDIS_URL`.
6. The `/ready` endpoint checks Redis as well as MySQL.
7. Sign-in is limited to 5 attempts per minute per IP. A client that goes over is blocked for 15 minutes, and the block holds even for the right password. Refresh and revoke allow 20 attempts per minute. Limits use `@nestjs/throttler` with a Redis storage. The default limit is 100 requests per minute per route.
8. `POST /users` needs `users:write`. `GET /users/:userId` needs `users:read`. Sign-up through `POST /auth/sign-up` is public and gives the `member` role, which holds `users:read` only. Role and permission management needs `roles:manage`.

## Consequences

- Easier: adding a role or a permission is a data change, with no deploy. Access tokens need no database read beyond the user lookup. Refresh revocation is immediate.
- Harder: Redis is now a dependency for authentication. If it is down, sign-in and refresh fail, and `/ready` reports it. Permission changes must invalidate the cache correctly, which is a place for bugs and needs tests.
- A permission read that races with a role change can put the old permissions back into the cache. Such an entry lives at most 60 seconds, which bounds the window. Stronger consistency would need a version number per user.
- Rate limits use the client IP. Behind a load balancer, the app must trust the proxy's forwarded address before the limits mean anything, and one shared IP can be blocked by others.
- Sign-in limits are per IP only. A distributed attack on one account is not stopped by them.
- Still open:
  - Whether accounts are self-service sign-up or created by administrators. The implementation keeps sign-up public for now. If administrators create accounts instead, `POST /auth/sign-up` must be removed.
  - Users created before sign-up existed have no password. They cannot sign in until a password is set, and no flow for that exists yet.
  - Revoking all refresh tokens when a password changes or a user is disabled. The store supports it through `TokenService.revokeAll()`, but no endpoint calls it yet.
- Decided during implementation:
  - Passwords are 12 to 128 characters. No composition rules are applied.
  - `ioredis` is the Redis client, recorded in the dependency commit.
  - `@nestjs/jwt` is not used. The package's own access-token support signs the tokens.
