# Headless backend: features, methods and non-functional requirements

- Status: inventory for discussion. Nothing here is decided; decisions go to ADRs.
- Date: 2026-12-16
- Compared with: Strapi 5 (docs.strapi.io) and Directus 11 (directus.com/docs), checked against the official documentation on 2026-12-16. Features marked _paid_ need a paid plan or license. A cell marked _not documented_ means the official docs did not mention it.

The goal is a headless backend that runs and can be operated in production: a team defines its data model, gets a secure API for it, and runs it with the usual operational tools. Migrations create the system tables, and the app creates user tables at runtime (ADR-0012, not yet implemented). The registry describes them for the API.

Column "Here" is the state of this repository: **yes**, **partial**, or **no**.

## 1. Functional features

### 1.1 Data model

| Feature                                                                          | Strapi 5                                                                        | Directus 11                                                                                                                | Here                                                            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Define tables and fields                                                         | Content-Type Builder, available in development only; writes `schema.json` files | Data Studio creates real tables at runtime, or introspects existing tables; composite keys and SQL views are not supported | partial: migrations create tables, registry rows describe them  |
| Field types: text, number, boolean                                               | yes                                                                             | yes                                                                                                                        | yes: string, text, integer, bigint, boolean                     |
| Field types: decimal, date, datetime, time, JSON, UUID, password/hash, rich text | yes                                                                             | yes: also CSV, geospatial, alias                                                                                           | no                                                              |
| Field validation: required, unique, min/max, length, regex, default value        | yes: min/max length and regex on text, min/max on numbers                       | required, unique, default on the field; validation rules per permission, not in the database                               | partial: required, unique                                       |
| Single types (one-record tables, e.g. site settings)                             | yes                                                                             | yes (singleton collections)                                                                                                | no                                                              |
| Relations: many-to-one                                                           | yes                                                                             | yes                                                                                                                        | yes: `relation_registry`                                        |
| Relations: one-to-many, many-to-many, polymorphic                                | yes                                                                             | yes (O2M, M2M, M2A)                                                                                                        | partial: O2M, O2O, M2M through a junction table; no polymorphic |
| Reusable field groups                                                            | components, dynamic zones                                                       | groups, M2A "builder" fields                                                                                               | no                                                              |
| Draft and publish                                                                | yes (free)                                                                      | content versioning, or a status field and permissions                                                                      | no                                                              |
| Localized content (i18n of data)                                                 | yes (free)                                                                      | O2M translations relation and a languages collection                                                                       | no                                                              |
| Content versions / history                                                       | Content History (_paid_, Growth)                                                | revisions on every update, restorable; content versioning (drafts per collection)                                          | no                                                              |
| Soft delete / archive                                                            | not documented                                                                  | archive field per collection; archived items still returned unless filtered                                                | no                                                              |
| Computed or alias fields                                                         | no                                                                              | alias fields (presentation only)                                                                                           | no                                                              |

### 1.2 Content API

| Feature                                             | Strapi 5                                                                                    | Directus 11                                                                                               | Here                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| REST CRUD per table                                 | yes                                                                                         | yes (`/items/:collection`)                                                                                | yes (`/api/:table`)                               |
| GraphQL                                             | plugin                                                                                      | yes                                                                                                       | no                                                |
| Filtering with operators, AND/OR                    | yes: `$eq` … `$between`, `$and`, `$or`, `$not`                                              | yes, `_and`/`_or`, filters on relations                                                                   | partial: operators, AND only                      |
| Sorting, field selection                            | yes                                                                                         | yes                                                                                                       | yes                                               |
| Pagination: page/offset, cursor, total count        | `page`/`pageSize` or `start`/`limit`, `meta.pagination.total`                               | `limit`/`offset`/`page`, `meta=total_count,filter_count`                                                  | partial: cursor and offset, no total              |
| Load related records (`populate` / nested `fields`) | yes                                                                                         | yes, with `deep`                                                                                          | partial: three levels, both directions; no `deep` |
| Full-text search                                    | `_q` parameter                                                                              | `search` parameter                                                                                        | no                                                |
| Aggregation and group by                            | no                                                                                          | yes (`aggregate`, `groupBy`)                                                                              | no                                                |
| Bulk create, update, delete                         | not in REST; server-side Query Engine only (`createMany` …)                                 | yes: POST, PATCH, DELETE on `/items/:collection` with arrays or a query                                   | no                                                |
| Import and export (CSV, JSON)                       | CLI: `strapi export`, `import`, `transfer`                                                  | export from the API (`export` parameter: CSV, JSON, XML, YAML); import of CSV and JSON in the Data Studio | no                                                |
| OpenAPI document of the generated API               | `strapi openapi generate` (experimental); the documentation plugin is not maintained for v5 | API reference generated from an OpenAPI specification                                                     | no                                                |
| Typed SDK for clients                               | `@strapi/client`                                                                            | `@directus/sdk`                                                                                           | no                                                |
| Realtime updates                                    | not documented (webhooks only)                                                              | WebSocket subscriptions, GraphQL subscriptions                                                            | no                                                |

### 1.3 Identity and access

| Feature                                             | Strapi 5                                                                        | Directus 11                                                                                                        | Here                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Email and password sign-in                          | yes (Users & Permissions plugin)                                                | yes                                                                                                                | yes                                                   |
| Access and refresh tokens, sign-out                 | JWT; refresh tokens and session list/revoke in `refresh` mode (not the default) | JWT with refresh token, or session cookies                                                                         | yes (refresh token families in Redis)                 |
| Static API tokens for servers                       | API tokens: read-only, full access, custom (free)                               | one static token per user                                                                                          | no                                                    |
| Social / OAuth2 / OIDC sign-in                      | OAuth providers                                                                 | OpenID, OAuth 2.0, LDAP, SAML (needs a license that includes SSO)                                                  | no                                                    |
| Two-factor authentication                           | not documented                                                                  | TOTP; a policy can require it                                                                                      | no                                                    |
| Password reset, email verification, invites         | reset and email confirmation                                                    | reset, invites (`POST /users/invite`)                                                                              | no                                                    |
| Admin SSO                                           | _paid_ (Growth add-on, Enterprise)                                              | same as sign-in SSO, license-gated                                                                                 | no                                                    |
| Roles and permissions                               | yes                                                                             | roles, policies                                                                                                    | yes (ADR-0006)                                        |
| Permissions per table and action                    | yes                                                                             | yes                                                                                                                | partial: one pair for all records, one for the schema |
| Permissions per field                               | private fields hidden from the API; field rules in the admin                    | yes, per permission                                                                                                | no                                                    |
| Permissions per record (rule such as "own records") | conditions (admin panel)                                                        | permission filter rules with `$CURRENT_USER`; also validation and presets per permission; IP allow-list per policy | no                                                    |
| Rate limiting                                       | via middleware                                                                  | yes                                                                                                                | yes (throttler on Redis)                              |

### 1.4 Files

| Feature                                  | Strapi 5                                         | Directus 11                                           | Here |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------------------------------- | ---- |
| Upload and store files                   | Media Library                                    | Files                                                 | no   |
| Storage adapters                         | local, Amazon S3 (providers)                     | local, S3, GCS, Azure, Cloudinary, Supabase           | no   |
| Image resizing and formats               | small, medium, large formats generated at upload | transforms on request at `/assets/:id`, named presets | no   |
| Folders, metadata, file field on a table | yes                                              | yes                                                   | no   |

### 1.5 Automation and extensibility

| Feature                               | Strapi 5                                                       | Directus 11                                                          | Here                        |
| ------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------- |
| Webhooks on record events             | yes (`entry.*`, `media.*`; not for users)                      | Flows: event trigger and request operation; incoming webhook trigger | no                          |
| Server hooks before and after a write | `lifecycles.js` per content type, Document Service middlewares | hook extensions (`filter`, `action`)                                 | no                          |
| Visual workflows                      | no                                                             | Flows: triggers event, webhook, schedule, manual, another flow       | no                          |
| Scheduled jobs                        | `cron` in `config/server`                                      | schedule trigger in Flows, schedule hooks                            | no                          |
| Custom endpoints                      | controllers, routes                                            | endpoint extensions                                                  | yes (it is a NestJS app)    |
| Plugins / extensions                  | plugins, marketplace                                           | extensions, marketplace                                              | no (NestJS modules instead) |
| Email sending                         | email feature with providers (free)                            | built in: SMTP, SES, Mailgun, sendmail; Liquid templates             | no                          |
| Publication review workflow           | Review Workflows (_paid_, Enterprise)                          | via Flows and permissions                                            | no                          |
| Scheduled publishing / releases       | Releases (_paid_, Growth)                                      | via Flows                                                            | no                          |

### 1.6 Administration

| Feature                                              | Strapi 5                                      | Directus 11                                                         | Here                                               |
| ---------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Admin web interface                                  | yes                                           | yes (Data Studio)                                                   | no                                                 |
| Content preview                                      | Preview (free); Live Preview (_paid_, Growth) | live preview with visual editing                                    | no                                                 |
| Dashboards                                           | no                                            | Insights                                                            | no                                                 |
| Activity log (who changed what)                      | Audit Logs (_paid_, Enterprise)               | `directus_activity`                                                 | partial: `changeset_log` for registry changes only |
| Schema snapshot, diff and apply between environments | schema files in git; data transfer CLI        | `/schema/snapshot`, `/schema/diff`, `/schema/apply`; `d6s sync` CLI | yes: migrations in git                             |
| Multiple projects or tenants in one instance         | not documented                                | not documented                                                      | no                                                 |

### 1.7 Licensing

- Strapi: open-source core; paid plans add the features marked _paid_.
- Directus: Monospace Sustainable Core License 1.0 (converts to GPL-3.0 after four years); free for organizations under USD 5M annual revenue and fewer than 50 employees. Some features, such as SSO, depend on the license.

### 1.8 Users and roles in the API

- Strapi: users of the API are a content type of the Users & Permissions plugin, with their own endpoints (`/api/auth/*`, `/api/users`). Webhooks do not fire for users.
- Directus: users, roles, policies and permissions are system collections (`directus_users`, `directus_roles`, `directus_policies`, `directus_permissions`). Users also have dedicated endpoints (`/users`, `/users/invite`, `/users/me/tfa/*`) for actions that a plain item write cannot do safely, such as hashing a password or inviting.

## 2. Methods: how each product is built

| Topic                             | Strapi 5                                                       | Directus 11                                                                        | Here today                                                                |
| --------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Source of the schema              | files in the code (`schema.json`), changed in development only | the database itself, read by introspection at startup                              | migrations create tables; registry rows describe them                     |
| Changing the schema in production | deploy new code (the builder runs in development only)         | API call at runtime, or `/schema/apply`                                            | new migration and a deploy, then a registry row                           |
| Query layer                       | Document Service API over a query engine on Knex               | services over Knex                                                                 | Knex only                                                                 |
| Generated API                     | routes per content type, generated at startup                  | one generic route per resource                                                     | one generic route `/api/:table`                                           |
| Schema cache                      | in memory, rebuilt at restart                                  | in memory and Redis, cleared on change                                             | in memory, cleared through Redis pub/sub                                  |
| Permissions model                 | role → action per content type                                 | roles → policies → permissions with filter rules, field lists, validation, presets | role → permission names (`records:read`)                                  |
| System tables                     | `strapi_*`, `admin_*`, `up_*`                                  | `directus_*`                                                                       | `table_registry`, `column_registry`, `changeset_log`, `users`, `roles`... |
| Extending                         | plugins in the code base                                       | extensions loaded at startup                                                       | NestJS modules in the code base                                           |
| Supported databases               | PostgreSQL, MySQL, MariaDB, SQLite                             | PostgreSQL, MySQL (and MariaDB), SQLite, MS SQL, Oracle, CockroachDB               | MySQL 8.4                                                                 |

## 3. Non-functional requirements

Each line is a candidate requirement. Targets are proposals to agree on.

| Area            | Requirement                                                                                      | Here                                   |
| --------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Correctness     | Every input is validated at the boundary; database errors become documented error codes          | yes                                    |
| Correctness     | Writes that must be consistent run in one transaction; unique rules are enforced by the database | partial                                |
| Security        | Passwords hashed with a slow hash; secrets only from the environment; no secret in logs          | yes                                    |
| Security        | Security headers, CORS allow-list, request body size limit                                       | no                                     |
| Security        | Every endpoint denies by default; public access is an explicit permission                        | partial: one permission for all tables |
| Security        | Dependency audit in CI                                                                           | no                                     |
| Performance     | p95 latency target for a list of 20 records on a 1M-row table (proposal: under 100 ms)           | not measured                           |
| Performance     | Indexes for filter and sort columns; a limit on page size and on filter depth                    | partial: page size limit               |
| Scalability     | Stateless app instances behind a load balancer; shared state in MySQL and Redis                  | yes                                    |
| Reliability     | Health and readiness checks, graceful shutdown                                                   | yes (`/health`, `/ready`)              |
| Reliability     | Timeouts on database and Redis calls; retry only for idempotent work                             | partial                                |
| Reliability     | Backups and a tested restore procedure                                                           | no                                     |
| Operability     | Structured logs with request ids; traces and metrics (NestJS Observe)                            | no                                     |
| Operability     | Migrations run as a release step; only user tables change at runtime, by an administrator        | partial                                |
| Operability     | Configuration validated at startup; tunables documented with their defaults                      | partial (see refactor plan step 5)     |
| Maintainability | One module per feature area; services free of HTTP and SQL details                               | partial                                |
| Testability     | Unit tests per module; integration tests on a real MySQL; focused e2e tests                      | yes                                    |
| API contract    | One response shape; stable error codes; OpenAPI document; versioning policy                      | partial: shape and codes               |
| Data protection | Export and delete a user's data on request; audit of access to personal data                     | no                                     |
| Portability     | Docker image; runs on Node.js 26; MySQL 8.4                                                      | partial: compose for development only  |
| Documentation   | README for setup; ADR per decision; API reference                                                | partial                                |

## 4. Open questions for the design

1. Who uses the product first: developers calling the API, or editors who need an admin interface?
2. Is an admin interface part of this repository, or a separate front-end project?
3. Which features from section 1 are required for the first production release?
4. Is GraphQL needed, or is REST with OpenAPI enough?
5. Are permissions per field and per record needed in the first release?
6. Is one database per customer (one instance each) acceptable, or is multi-tenancy required?
7. Is MySQL the only database to support?
8. One query layer (Knex only) or two (Knex and TypeORM)? Decided: Knex only (ADR-0008).
