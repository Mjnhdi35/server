# Branches and worktrees

- Work in the main checkout on a new branch, not in a worktree. Before changing files: check `git status`, then `git switch main`, `git pull --ff-only`, `git switch -c <type/short-name>`.
- If there are uncommitted changes, or the pull cannot fast-forward, stop and ask. Do not stash, reset or discard them.
- Use a worktree only when the user asks for one, or for a second task that runs at the same time.
- To create a worktree, use `scripts/worktree-setup.sh <short-name> <type/short-name>`. It creates `.claude/worktrees/<short-name>` from `main`. Do not create worktrees by hand, and do not create them in any other place.
- Do not copy `.env.local` into a worktree. The symlink `apps/server/.env.local` is the only copy. Do not print its values; read variable names only.
- The setup script does not install dependencies. Run `pnpm install --frozen-lockfile` at the root of the worktree. Dependency rules are in `.claude/rules/dependencies.md`.
- A branch created by the Claude Code harness may have a generated name. Rename it to `type/short-name` before the first push (`git branch -m <new-name>`), as `git-workflow.md` requires. Never push a `wip/`, `claude/` or default worktree branch.
- The MySQL database is shared by all worktrees. Run the migration scripts in one worktree at a time.
- Commit only when the user asks. Push and open pull requests only when the user asks.
- Remove a worktree with `git worktree remove <path>` only when the user asks. Never use `--force`, and never delete branches, without asking.
- In a worktree, do not touch files in another worktree or in the main checkout.
