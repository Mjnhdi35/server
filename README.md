# server

A NestJS backend application written in TypeScript (ESM).

> **Status:** early-stage. The project has one sample controller (`GET /`), a
> MySQL connection, and validated configuration. No business features or
> authentication are implemented yet.

## Requirements

- Node.js 26 LTS (the version used in CI)
- npm (the lockfile is `package-lock.json`)

## Getting started

Start MySQL, then the app:

```bash
cp .env.example .env.local   # then change the passwords in .env.local
docker compose up -d --wait mysql
npm ci
npm run start:dev
```

## Configuration

The environment is read from `.env.${APP_ENV}`. `APP_ENV` defaults to `local`, so
the app reads `.env.local`. CI sets `APP_ENV=ci` and reads `.env.ci`.

Every variable is validated at startup by the Zod schema in
[src/config/env.schema.ts](src/config/env.schema.ts). The app stops with an error
if a variable is missing or invalid; there are no defaults.

Docker Compose reads the same file. `docker compose` uses `APP_ENV` to pick the
file, so start MySQL with the same `APP_ENV` as the app.

For the MySQL service, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, and
`DB_PASSWORD` must match the `MYSQL_*` variables in the same file.

## Scripts

| Command               | Description                                                  |
| --------------------- | ------------------------------------------------------------ |
| `npm run start`       | Start the application once                                   |
| `npm run start:dev`   | Start in watch mode                                          |
| `npm run start:debug` | Start with the debugger attached, in watch mode              |
| `npm run build`       | Compile to `dist/` with the Nest CLI                         |
| `npm run typecheck`   | Type-check the project without emitting files                |
| `npm run start:prod`  | Run the compiled app from `dist/main.js` (run `build` first) |
| `npm run lint`        | Lint `src/` and `test/` with oxlint (type-aware)             |
| `npm run format`      | Format `src/` and `test/` with Prettier                      |
| `npm test`            | Run unit tests (`**/*.spec.ts`) with Vitest                  |
| `npm run test:watch`  | Run unit tests in watch mode                                 |
| `npm run test:cov`    | Run unit tests with coverage                                 |
| `npm run test:e2e`    | Run end-to-end tests (`**/*.e2e-spec.ts`)                    |

## Project structure

```
src/
  main.ts                  # Bootstraps the app and listens on PORT
  app.module.ts            # Root module: configuration and MySQL connection
  app.controller.ts        # Sample controller
  app.service.ts           # Sample service
  app.controller.spec.ts   # Unit test, next to the code it covers
  config/
    env.schema.ts          # Zod schema for environment variables
    env.schema.spec.ts     # Unit tests for the schema
test/
  app.e2e-spec.ts          # End-to-end test
docker-compose.yml         # MySQL 8.4 for local development and CI
```

Unit tests sit next to the code they cover. End-to-end tests live in `test/`.

## Testing

Unit tests and end-to-end tests use separate Vitest configurations
(`vitest.config.ts` and `vitest.config.e2e.ts`). Both skip `.claude/`, so the
copies of the source tree in local Claude Code worktrees are not run twice.

## Continuous integration

The workflow in [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on
pull requests to `main`. It installs dependencies with `npm ci`, starts MySQL
with Docker Compose (`APP_ENV=ci`), then runs lint, unit tests, end-to-end tests,
and the build on Node.js 26.

## Contributing

Branch, commit, and pull request conventions are described in
[docs/git-workflow.md](docs/git-workflow.md). Release history is recorded in
[CHANGELOG.md](CHANGELOG.md).

## Observability

Telemetry is not connected yet. [NestJS Observe](https://observe.nestjs.com)
is the planned destination for traces, errors, logs, and metrics. To connect it,
run:

```bash
npx @nestjs/observe link
```

This installs `@nestjs/observe`, wires it into the app, and writes
`OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` to `.env`. Until `ObserveModule` is
registered, nothing is sent.

## License

This project is private and unlicensed (`"license": "UNLICENSED"` in
`package.json`).
