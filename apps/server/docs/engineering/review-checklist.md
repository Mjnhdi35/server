# Code review checklist

Use this on every pull request, in addition to the Definition of Done. Repository rules in `.claude/rules/` are not repeated here.

- [ ] The change does one thing, and the title says what it is.
- [ ] Any change to a route, request body, response body, status code or error code is called out in the PR as a contract change.
- [ ] Every new input (body, parameter, query, header, environment variable) is validated at the boundary before a service uses it.
- [ ] Errors are thrown as `BusinessError` or as `HttpException` and reach the client through the global filter. No raw database or stack information is returned.
- [ ] No token, password, full request body or personal data is logged.
- [ ] The new branches in the code have tests, including the failure path.
- [ ] A new dependency is needed for the change, is pinned in the lock file, and is compatible with Node 26 and ESM.
- [ ] A new module, service or provider has at least one caller.
- [ ] Controllers contain no business rule and no database query.
- [ ] A decision that future changes depend on has an ADR, or the PR links to one.
- [ ] A new git worktree was created under `.claude/worktrees/` from `main`, as `.claude/rules/worktrees.md` describes.
