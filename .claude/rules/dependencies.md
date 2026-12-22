# Dependencies

- Do not add, remove, or upgrade a pnpm package unless the user approves that specific package in the current request. Approval for one package does not cover another.
- Before asking, state the package name, why it is needed, which existing package or first-party NestJS package could do the job instead, and the change in `package.json`.
- Do not run `pnpm add`, `pnpm remove`, or `pnpm update`, and do not run a script that does, until the user has approved it.
- Do not edit `package.json` or `pnpm-lock.yaml` by hand to add a dependency.
- Agents may run `pnpm install` and `pnpm install --frozen-lockfile`, without naming a package, to install what `package.json` already lists. If that changes `pnpm-lock.yaml`, say so.
- Do not add a package that duplicates a feature already covered by the project (for example, `class-validator` next to `zod`).
- After approval, commit `package.json` and `pnpm-lock.yaml` together in a `chore(deps): ...` commit with the reason in the body.
