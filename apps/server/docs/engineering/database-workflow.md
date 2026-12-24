# Database workflow: bootstrap, reset and hot reload

There are no migrations (ADR-0015). `src/core/bootstrap/bootstrap.json` describes the system tables, and the bootstrap creates them.

| Step       | Command                 | What it changes                                                                                   |
| ---------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| Bootstrap  | `pnpm run db:bootstrap` | Creates the system tables, foreign keys, registry rows and default roles that the database lacks. |
| Reset      | `pnpm run db:reset`     | Drops every table of `DB_NAME`, then runs the bootstrap. Every row is lost.                       |
| Hot reload | `pnpm run start:dev`    | The running code only. It never touches the database.                                             |

## What the bootstrap does not do

- The app never runs it at startup. If the registry tables are missing, `/api` answers `REGISTRY_NOT_INITIALIZED`.
- It does not add a column to a system table that already exists, and it changes or removes nothing. After such a change to `bootstrap.json`, reset the database.

Running instances see a new schema without a restart: the bootstrap and registry writes publish `registry:schema-changed` on Redis.

## Adding a user table

`POST /api/table_registry` creates the table while the app runs (ADR-0012), as an admin. Grant other roles access with `POST /api/table_permissions`.

## After a reset

A reset deletes every user. Sign up again, then grant the admin role:

```bash
pnpm run db:seed:admin <email>
```

## Which database

Every command reads `.env.${APP_ENV}` (`.env.local` by default). `db:reset` refuses to run when `NODE_ENV=production`.
