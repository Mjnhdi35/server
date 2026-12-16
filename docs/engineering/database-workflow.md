# Database workflow: migration, bootstrap, reset and hot reload

Four steps change what the running app sees. Each one has its own job, and none of them does another's.

| Step       | Command                | What it changes                                                                                                                                                                                                                                                | Run it when                                                                                                                               |
| ---------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Migration  | `npm run db:migrate`   | The physical tables in MySQL: create, alter, drop, seed rows such as the default roles.                                                                                                                                                                        | A migration file is new to this database: you wrote one, or you pulled one from git.                                                      |
| Bootstrap  | `npm run db:bootstrap` | The registry rows of the system tables (`table_registry`, `column_registry`, `relation_registry`, `changeset_log`, `users`, `roles`, `user_roles`, `table_permissions`) and the relations between them, read from `src/registry/bootstrap/system-tables.json`. | After a migration that changes a system table, after you edit `system-tables.json`, and after every reset.                                |
| Reset      | `npm run db:reset`     | Drops every table of `DB_NAME`, applies every migration, then runs the bootstrap. Every row is lost.                                                                                                                                                           | The database is in a state you do not want to repair by hand, its schema came from an older set of migrations, or you want a clean start. |
| Hot reload | `npm run start:dev`    | The TypeScript code of the running process. It restarts the app when a file under `src/` changes. It never touches the database.                                                                                                                               | You change code.                                                                                                                          |

## What each step does not do

- The app never runs a migration or the bootstrap at startup. If the registry tables are missing, `/api` answers `REGISTRY_NOT_INITIALIZED`.
- Hot reload does not apply a migration you just saved, and it does not read `system-tables.json`. Run `db:migrate` or `db:bootstrap` for those.
- The bootstrap registers only system tables. It never creates a table, and it never registers a user table.
- The bootstrap only adds what is missing. It refuses to change a system column that is already registered with a different definition; reset the database in that case.

## Registry changes reach a running app without a restart

`db:bootstrap`, `db:reset` and writes to `/api/table_registry`, `/api/column_registry` or `/api/relation_registry` publish `registry:schema-changed` on Redis. Every running instance drops its in-memory schema and reads the registry again on the next request. Keep `start:dev` running while you migrate, bootstrap or reset.

## Adding a user table

1. Write a migration that creates the table (see `.claude/rules/database.md`), and run `npm run db:migrate`.
2. Register it with `POST /api/table_registry`, then its columns with `POST /api/column_registry`, as an admin.
3. For each foreign key, describe it with `POST /api/relation_registry`, with an alias if the other table should read it back.
4. Grant access to non-admin roles with `POST /api/table_permissions`.

No restart is needed. The registry describes the table; it does not create it.

## After a reset

A reset deletes every user, so tokens already issued stop working. Sign up again, then grant the admin role:

```bash
npm run db:seed:admin -- <email>
```

## Which database

Every command reads `.env.${APP_ENV}` (`.env.local` by default). `db:reset` refuses to run when `NODE_ENV=production`. The local database is shared by all worktrees, so run these commands in one worktree at a time. Integration tests reset their own database, `registry_it`, and never touch `DB_NAME`.
