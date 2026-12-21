---
name: write-server-code
description: How to generate or change code in apps/server so it fits this repository - where code goes, which packages and APIs to use, and the checks to run before saying the work is done. Use when writing, editing, refactoring or reviewing TypeScript in apps/server, including new endpoints, services, modules and tests.
license: MIT
---

# Writing code in apps/server

The rules live in `apps/server/AGENTS.md` and `apps/server/.claude/rules/`. This skill is the procedure for applying them and the list of mistakes agents make most often in this repository. When this skill and a rule disagree, the rule wins.

## 1. Before you write

1. Read `apps/server/AGENTS.md` and every rule file whose `paths` matches the files you will touch.
2. Find the feature folder that is closest to your change (`src/users/`, `src/records/`, `src/auth/`). Copy its layout and naming instead of inventing a new one.
3. Check for an existing helper or package before writing one. Repository packages first: `@monorepo/validation` for Zod, then the first-party `@nestjs/*` packages listed in AGENTS.md, then Node.js built-ins.
4. If the change needs a new dependency, stop and ask the user. Do not run `pnpm add` or `pnpm install` unless the current request asks for it.

## 2. While you write

These are the mistakes that pass a quick read but fail the checks:

- **Imports.** Relative imports end in `.js`. Use `node:` for built-ins. Use `import.meta.dirname`, never `__dirname`.
- **Validation.** Request bodies, parameters and query strings are validated with a Zod schema through `@Body({ schema })`, `@Param(..., { schema })` or `@Query(..., { schema })`. Do not add `class-validator`, `ValidationPipe` or decorator-based DTO validation. Import Zod from `@monorepo/validation`, not from `zod`.
- **Types.** No `any`. Do not use `as` to force a type on data from outside the process; parse it. Do not use `!`. Explicit return types on exported functions and public service methods.
- **Async.** Every promise is awaited, returned or handled. Use `node:fs/promises`, never `*Sync` in request or background code. Pass an `AbortSignal` to outbound calls.
- **Layers.** Controllers only translate HTTP. Services hold rules. Queries and external clients live in repositories or providers injected through the constructor. Never create a service with `new`.
- **No dead code.** Do not add a module, provider or helper with no caller yet.
- **Comments.** Only where the reason is not visible in the code. No `TODO`, `FIXME` or `HACK`.
- **Errors.** Use Nest `HttpException` subclasses or a domain error mapped by a filter. Never return stack traces, SQL text or internal messages to the client.
- **Logs and secrets.** Never log passwords, tokens or full request bodies. Read secrets only from configuration.
- **Tests.** Mock is `vi.fn()` (Vitest, ESM). A behavior change needs a test that names the behavior and covers its failure path. Test files: `*.spec.ts` next to the code, `*.e2e-spec.ts` in `test/`.
- **Database.** Schema changes go through migrations (see the `nestjs-data` skill and `.claude/rules/database.md`). Do not run `db:reset` or `db:migrate:prod`.

## 3. Before you say it works

Run these from the repository root, in this order. Use the output, not your expectation, as evidence.

```bash
pnpm --filter "./libs/*" run build
pnpm --filter server run lint
pnpm --filter server run typecheck
pnpm --filter server run test
pnpm run format:check
pnpm --filter server run build
```

- Build `libs/*` first. `@monorepo/validation` resolves to `dist/`, so typecheck and tests fail until it is built. That failure is not a bug in the code you changed.
- Run `test:e2e` only when the change touches HTTP wiring, validation or error mapping, and only if MySQL and Redis are available. If they are not, say so. Do not report an e2e result you did not get.
- If a command fails, read the first error, fix the cause, and run the command again. Do not disable a lint rule or add `@ts-ignore` to pass.

Before you finish, search your diff for the forbidden patterns:

```bash
git diff -- apps/server | grep -nE "class-validator|jest\.fn|from 'zod'|__dirname|\bany\b|as any|TODO|FIXME|HACK|npm (run|ci|i )"
```

Any match needs a reason or a fix. `from 'zod'` inside `libs/validation` is the only allowed import.

## 4. How to report

- State what you changed, which commands you ran, and each command's exit code.
- Quote the failing line of any command that did not pass.
- Say what you did not verify. Do not write "all checks pass" unless you ran every command above in this session and they passed.
- Do not commit, push or open a pull request unless the request asks for it.
