# Working with git worktrees

- The main checkout (`server/`) stays on `main`. Do feature and fix work in a separate worktree.
- Create a worktree with `scripts/worktree-add.sh <type/short-name>`. It creates the branch from `main`, puts the worktree in `.claude/worktrees/`, links the main checkout's `.env.local`, and runs `npm ci`. Do not create worktrees by hand.
- Do not copy `.env.local` into a worktree. The symlink is the only copy. Do not print its values; read variable names only.
- Run `npm` commands inside the worktree. Use `npm i <pkg>` to add a dependency and commit `package.json` and `package-lock.json` together.
- A branch created by the Claude Code harness may have a generated name. Rename it to `type/short-name` before the first push (`git branch -m <new-name>`), as `git-workflow.md` requires. Never push a `wip/`, `claude/` or default worktree branch.
- The MySQL database is shared by all worktrees. Run `npm run test:e2e` and the migration scripts in one worktree at a time.
- Commit only when the user asks. Push and open pull requests only when the user asks.
- Remove a worktree with `git worktree remove <path>` only when the user asks. Never use `--force`, and never delete branches, without asking.
- Before editing files, check `git status` in the worktree you are working in. Do not touch files in another worktree.
