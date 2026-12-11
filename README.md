# server

A NestJS backend application written in TypeScript (ESM).

> **Status:** early-stage. The project currently contains only the NestJS starter
> skeleton: one sample controller (`GET /`) and one sample service. No business
> features, database, or authentication are implemented yet.

## Requirements

- Node.js 26 LTS (the version used in CI)
- npm (the lockfile is `package-lock.json`)

## Getting started

```bash
npm ci
npm run start:dev
```

The server listens on `PORT` (default `3000`).

## Scripts

| Command               | Description                                                  |
| --------------------- | ------------------------------------------------------------ |
| `npm run start`       | Start the application once                                   |
| `npm run start:dev`   | Start in watch mode                                          |
| `npm run start:debug` | Start with the debugger attached, in watch mode              |
| `npm run build`       | Compile to `dist/` with the Nest CLI                         |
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
  app.module.ts            # Root module
  app.controller.ts        # Sample controller
  app.service.ts           # Sample service
  app.controller.spec.ts   # Unit test, next to the code it covers
test/
  app.e2e-spec.ts          # End-to-end test
```

Unit tests sit next to the code they cover. End-to-end tests live in `test/`.

## Testing

Unit tests and end-to-end tests use separate Vitest configurations
(`vitest.config.ts` and `vitest.config.e2e.ts`). Both skip `.claude/`, so the
copies of the source tree in local Claude Code worktrees are not run twice.

## Continuous integration

The workflow in [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on
pushes and pull requests to `main`. It installs dependencies with `npm ci`, then
runs lint, unit tests, end-to-end tests, and the build on Node.js 26.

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
