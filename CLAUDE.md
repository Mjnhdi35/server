# Monorepo

Two apps share this repository. Each has its own `package.json`, lock file, `node_modules`,
`CLAUDE.md` and `.claude/` (rules and skills). They form one pnpm workspace
(`pnpm-workspace.yaml`): run `pnpm install` at the root, then run an app's scripts with
`pnpm --filter server <script>` or `pnpm --filter web <script>`.

| App           | What it is                                         | Read first                                                             |
| ------------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
| `apps/server` | NestJS API, MySQL through Knex, the table registry | `apps/server/CLAUDE.md` and every file in `apps/server/.claude/rules/` |
| `apps/web`    | Next.js front end with shadcn/ui on Base UI        | `apps/web/CLAUDE.md`                                                   |

## Pick the app before you start

Decide from the request which app the task belongs to, say it in one line, then work only
inside that folder.

- Backend: API, endpoint, database, migration, table or column registry, records, auth,
  roles, permissions, queues, health checks, NestJS → `apps/server`.
- Front end: page, screen, component, form, layout, style, Tailwind, shadcn, Next.js → `apps/web`.
- Repository: CI, git, worktrees, this file, both apps at once → the root, with `.claude/rules/`.

A task that changes both apps (for example a new API field shown in a page) is done in two
steps: the server first, then the web, each with its own rules and skills.

## Skills

Skills live with their app and show up with its path as a prefix (`apps/server:nestjs-data`,
`apps/web:shadcn`). Load only the skills of the app you are working in: never a `apps/web:`
skill for backend work, never an `apps/server:` skill for front-end work.

## Rules for the whole repository

`.claude/rules/` holds the rules that apply to every app: git workflow, worktrees and
dependencies. The rules of an app apply on top of them, and win when they are more specific.
