# Agent skills

The NestJS skills come from the Claude Code plugin `nestjs@nestjs`. The repository also keeps vendored copies in `apps/server/.claude/skills/` (`nestjs`, `nestjs-auth`, `nestjs-data`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`). These copies are kept on purpose for now and must not be deleted without a new decision. The plugin is the newer source for NestJS behavior and API facts. Where the plugin text conflicts with this repository's rules (`AGENTS.md`, `.claude/rules/`), the copies follow the repository. The adaptations are listed below, and they must be re-applied whenever the copies are re-synced with the plugin.

## Adaptations to repository rules

- `nestjs-feature`: `class-validator` and `ValidationPipe` are removed. Validation is Zod with `@Body({ schema })`, as `.claude/rules/database.md` requires.
- `nestjs`: `Node.js 20+` is changed to Node.js 26, as `.claude/rules/nodejs.md` requires. The `@IsOptional()` pitfall and the `class-validator` line in "Other skills" are removed.
- `nestjs/references/docs-map.md`: the `ValidationPipe` row is removed.
- `nestjs-production/references/production.md`: the `class-validator` note is removed.
- `nestjs` and `nestjs-feature`: the references to `@nestjs/drizzle` and `@nestjs/typeorm` are replaced with the repository's `KNEX` provider (`src/database/knex.ts`).
- `nestjs-production/references/production.md`: the database health indicator uses `KNEX` and Knex, not Drizzle.
- `nestjs-testing/references/testing.md`: the database notes describe MySQL through Knex, not PGlite.
- `nestjs-data` has no plugin marker. Its `SKILL.md` is written for this repository and is not synced from the plugin.

## What to install

| Item            | Value                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Plugin          | `nestjs@nestjs`                                                       |
| Version checked | `0.1.4` (installed commit `5e70f0b0b142d79a3da6004b0e6fd09fb8c260d9`) |
| Marketplace     | `nestjs`, from GitHub `nestjs/agent-skills`                           |
| Scope used      | user (installed under the developer's own Claude Code configuration)  |

## How it is enabled

The developer has disabled this plugin in their user settings (`~/.claude/settings.json`), so in this repository the copies in `apps/server/.claude/skills/` are the only NestJS skills loaded. Developers who keep the plugin enabled see both sets. The plugin was enabled there with:

- `enabledPlugins`: `"nestjs@nestjs": true`
- `extraKnownMarketplaces`: an entry named `nestjs` whose source is `github` with repo `nestjs/agent-skills`

The repository's `.claude/settings.json` does not enable this plugin. Each developer installs and enables it in their own configuration. Install through the Claude Code plugin interface, using the marketplace above; the exact command for your Claude Code version is in the plugin's own documentation.

To confirm it works, start a Claude Code session in the repository and check that the skills listed below appear.

## Skills provided

| Skill                      | Use it for                                                    |
| -------------------------- | ------------------------------------------------------------- |
| `nestjs:nestjs`            | Project layout, module system, Nest CLI, mistakes agents make |
| `nestjs:nestjs-auth`       | Sign-in, bearer tokens, guards, permissions                   |
| `nestjs:nestjs-data`       | Database integration, migrations, transactions                |
| `nestjs:nestjs-feature`    | Endpoints, validation, status codes, error bodies             |
| `nestjs:nestjs-production` | Config, logs, health checks, rate limiting, shutdown          |
| `nestjs:nestjs-testing`    | Unit and end-to-end tests, test databases, Vitest in ESM      |

## Updating

When the plugin version changes, re-read the skills against the Definition of Done and the repository rules, then update the version and commit in this file.
