# Agent skills

The NestJS skills come from the Claude Code plugin `nestjs@nestjs`. The repository also keeps vendored copies in `.claude/skills/` (`nestjs`, `nestjs-auth`, `nestjs-data`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`). These copies are kept on purpose for now and must not be deleted without a new decision. The plugin is the newer source: if the two differ, follow the plugin and update the copies in a separate PR.

## What to install

| Item | Value |
| --- | --- |
| Plugin | `nestjs@nestjs` |
| Version checked | `0.1.4` (installed commit `5e70f0b0b142d79a3da6004b0e6fd09fb8c260d9`) |
| Marketplace | `nestjs`, from GitHub `nestjs/agent-skills` |
| Scope used | user (installed under the developer's own Claude Code configuration) |

## How it is enabled

Checked on the developer machine in the user settings file (`~/.claude/settings.json`), which contains:

- `enabledPlugins`: `"nestjs@nestjs": true`
- `extraKnownMarketplaces`: an entry named `nestjs` whose source is `github` with repo `nestjs/agent-skills`

The repository's `.claude/settings.json` does not enable this plugin. Each developer installs and enables it in their own configuration. Install through the Claude Code plugin interface, using the marketplace above; the exact command for your Claude Code version is in the plugin's own documentation.

To confirm it works, start a Claude Code session in the repository and check that the skills listed below appear.

## Skills provided

| Skill | Use it for |
| --- | --- |
| `nestjs:nestjs` | Project layout, module system, Nest CLI, mistakes agents make |
| `nestjs:nestjs-auth` | Sign-in, bearer tokens, guards, permissions |
| `nestjs:nestjs-data` | Database integration, migrations, transactions |
| `nestjs:nestjs-feature` | Endpoints, validation, status codes, error bodies |
| `nestjs:nestjs-production` | Config, logs, health checks, rate limiting, shutdown |
| `nestjs:nestjs-testing` | Unit and end-to-end tests, test databases, Vitest in ESM |

## Updating

When the plugin version changes, re-read the skills against the Definition of Done and the repository rules, then update the version and commit in this file.
