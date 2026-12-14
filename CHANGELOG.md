# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Table registry foundation (ADR-0007), in `src/registry/`: bootstrap document schema
  validated with Zod, logical column types mapped to MySQL, a pure planner that orders
  changesets in two phases, a pure DDL generator, a changeset engine that records
  `pending`, `applied` and `failed` states, and a repository that parses every
  registry row with Zod.
- Integration tests against MySQL in a dedicated `registry_it` database
  (`npm run test:integration`).

- `typecheck` script (`tsc --noEmit`).
- MySQL 8.4 service in `docker-compose.yml`, configured from `.env.${APP_ENV}`.
- Environment validation with Zod (`src/config/env.schema.ts`) through `@nestjs/config`.
  The app refuses to start when a required variable is missing; there are no defaults.
- TypeORM connection to MySQL, with `synchronize` disabled.
- `.env.example` as the template for local settings.
- GitHub Actions CI workflow that runs lint, unit tests, end-to-end tests, and build
  on Node.js 26 for pushes and pull requests to `main`.
- Pull request template with Summary, Changes, Testing, Risks, and Checklist sections.
- Git workflow guide in `docs/git-workflow.md`.
- This changelog.

### Changed

- CI runs on pull requests to `main` only. It no longer runs a second time after each merge.
- The end-to-end job starts MySQL with Docker Compose and runs with `APP_ENV=ci`.
- `PORT` is read from the validated configuration instead of falling back to `3000`.
- Protected `main` with a ruleset that requires a pull request and passing CI.
- Rewrote `README.md` for this project, replacing the NestJS starter template text.

### Fixed

- Unit and end-to-end Vitest configurations now skip `.claude/`, so source copies in
  local Claude Code worktrees are not tested twice.

No release has been tagged yet. The starting point is the NestJS application skeleton
(`9bfffec`), which has a sample `GET /` endpoint, a unit test, and an end-to-end test.
