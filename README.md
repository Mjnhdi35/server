# nestjs_backend

| App                        | Stack                               |
| -------------------------- | ----------------------------------- |
| [apps/server](apps/server) | NestJS, MySQL (Knex), Redis         |
| [apps/web](apps/web)       | Next.js, React, shadcn/ui (Base UI) |

Each app installs and runs on its own:

```bash
cd apps/server && pnpm install --frozen-lockfile && pnpm run start:dev
cd apps/web && pnpm install --frozen-lockfile && pnpm run dev
```

Git workflow: [docs/git-workflow.md](docs/git-workflow.md).
