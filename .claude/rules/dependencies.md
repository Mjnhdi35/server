# Dependencies

- Do not add, remove, or upgrade an npm package unless the user approves that specific package in the current request. Approval for one package does not cover another.
- Before asking, state the package name, why it is needed, which existing package or first-party NestJS package could do the job instead, and the change in `package.json`.
- Do not run `npm i`, `npm install`, `npm uninstall`, or `npm update`, and do not run a script that does, until the user has approved it.
- Do not edit `package.json` or `package-lock.json` by hand to add a dependency.
- Agents do not run `npm ci` or any install command, including after approval. The user runs them and pastes the output.
- Do not add a package that duplicates a feature already covered by the project (for example, `class-validator` next to `zod`).
- After approval, commit `package.json` and `package-lock.json` together in a `chore(deps): ...` commit with the reason in the body.
