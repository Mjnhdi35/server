# Definition of Done

A change is done when every item below is true for it. Items that do not apply are marked as not applicable in the PR description, with the reason.

- [ ] The behaviour it changes has a test that fails without the change.
- [ ] `pnpm run lint`, `pnpm run typecheck`, `pnpm test` and `pnpm run build` pass locally, and the output was read, not assumed.
- [ ] If HTTP or database behaviour changed: `pnpm run test:e2e` passes on a throwaway MySQL 8.4 database, and the PR says which port and which environment were used.
- [ ] If the schema changed: the Knex migration was applied locally, the bootstrap was run, and the revert was run once.
- [ ] If an API response, error body or status code changed: the PR states it as a contract change, and the change was approved.
- [ ] If a decision was made that a future change would need to know about: an ADR exists under `docs/adr/`, with the right status.
- [ ] No secret, token or personal data appears in code, tests, logs or the PR text.
- [ ] The PR contains only this change. Unrelated formatting or refactoring is a separate PR.
- [ ] CI passes on the pull request.
- [ ] The PR description lists what was run, what was not run, and what only CI can confirm.
