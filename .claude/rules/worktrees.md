# Working with git worktrees

- The main checkout (`server/`) stays on `main`. Do feature and fix work in a separate worktree.
- Create a worktree with `scripts/worktree-setup.sh <short-name> <type/short-name>`. It creates `.claude/worktrees/<short-name>` from `main`. Do not create worktrees by hand, and do not create them in any other place.
- Do not copy `.env.local` into a worktree. The symlink `apps/server/.env.local` is the only copy. Do not print its values; read variable names only.
- The user runs npm commands inside the app folder of the worktree (`apps/server`, `apps/web`), and the agent reads the output the user pastes. Dependency rules are in `.claude/rules/dependencies.md`.
- The setup script links an app's `node_modules` from the main checkout only when that app's `package-lock.json` matches `main`. Otherwise the user runs `npm ci` in that app folder of the worktree.
- A branch created by the Claude Code harness may have a generated name. Rename it to `type/short-name` before the first push (`git branch -m <new-name>`), as `git-workflow.md` requires. Never push a `wip/`, `claude/` or default worktree branch.
- The MySQL database is shared by all worktrees. Run `npm run test:e2e` and the migration scripts in one worktree at a time.
- Commit only when the user asks. Push and open pull requests only when the user asks.
- Remove a worktree with `git worktree remove <path>` only when the user asks. Never use `--force`, and never delete branches, without asking.
- Before editing files, check `git status` in the worktree you are working in. Do not touch files in another worktree.
