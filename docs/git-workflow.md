# Git workflow

This project uses trunk-based development with short-lived branches, tuned for a
solo developer.

## Principles

- `main` is the only long-lived branch. It must always be in a stable state.
- Do feature and fix work on a separate branch, not directly on `main`.
- Keep branches short-lived. Merge a branch as soon as its work is complete.
- Delete a branch after it has been merged.
- Avoid unnecessary branches and complex merge strategies.

## Branch names

Use a type prefix and a short, kebab-case description:

| Prefix      | Use for                                  |
| ----------- | ---------------------------------------- |
| `feat/`     | New functionality                        |
| `fix/`      | Bug fixes                                |
| `refactor/` | Code changes that do not change behavior |
| `docs/`     | Documentation only                       |
| `test/`     | Adding or updating tests                 |
| `chore/`    | Maintenance, configuration, and tooling  |
| `perf/`     | Performance improvements                 |

Examples: `feat/user-authentication`, `fix/payment-validation`, `chore/ci-setup`.

Do not use generic names such as `dev`, `update`, `temp`, or `test1`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>
```

Allowed types: `feat`, `fix`, `refactor`, `docs`, `test`, `perf`, `chore`,
`build`, `ci`, `style`.

Examples:

```
feat(auth): add refresh token support
fix(api): handle invalid request payloads
ci: run lint, test, and build on pull requests
docs(readme): update installation instructions
```

Guidelines:

- Each commit should have one logical purpose.
- Do not mix unrelated changes in one commit.
- Do not commit generated files, secrets, credentials, or build artifacts.
- Review the staged diff (`git diff --staged`) before committing.
- Do not amend or rewrite commits that have been pushed to a shared branch.

## Daily flow

```bash
git switch main
git pull --ff-only
git switch -c feat/short-description

# work, then commit in logical steps
git add <files>
git commit -m "feat(scope): describe the change"

git push -u origin feat/short-description
```

Open a pull request when you want CI to check the change or when you want a
reviewable record. For very small changes, you can merge directly after CI
passes.

## Pull requests

- Title follows Conventional Commits, for example `feat(auth): add refresh token support`.
- Use the template in [.github/pull_request_template.md](../.github/pull_request_template.md).
- Check that CI passes before merging.
- Review the full diff before merging.
- Use a merge strategy that keeps history simple and consistent. Do not force-push
  to `main`.

## Git worktrees

Git worktrees are supported for parallel work, for example with Claude Code. Each
worktree needs its own branch, and the branch name must follow the rules above.
Remove a worktree and its branch after the work is merged.

Worktree folders under `.claude/worktrees/` are ignored by Git and by Vitest.

## Protected operations

Avoid these unless you intend to rewrite history or remove data:

- Force pushes to `main` or any shared branch.
- `git reset --hard` or `git clean -fd` on work you have not committed.
- Deleting branches or tags that contain unmerged work.

## Releases

Releases are not automated yet. When preparing one:

1. Confirm that CI passes on `main`.
2. Choose a version using [Semantic Versioning](https://semver.org/).
3. Move the `Unreleased` entries in [CHANGELOG.md](../CHANGELOG.md) under the new version and date.
4. Create an annotated tag such as `v0.1.0` and push it.
