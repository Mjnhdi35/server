# Git workflow for Claude

The full workflow, including branch and commit conventions, is in [docs/git-workflow.md](../../docs/git-workflow.md). This file lists only the rules Claude must follow when acting on the repository.

- Do not commit, push, merge, tag, create a release, or open a pull request unless the user asks for that action in the current request.
- Approval from an earlier request does not carry over to a new one.
- Before changing files, check `git status` and the current branch. Do not overwrite or discard uncommitted changes that are not part of the task.
- `main` is protected: never commit to it. When starting work while on `main`, update it (`git pull --ff-only`), create a new branch with `git switch -c <type/short-name>`, and work there, in this checkout. Work that continues an existing branch stays on that branch.
- Do not use git worktrees.
- Do not switch branches while there are uncommitted changes that could be affected.
- Name new branches with a type prefix from docs/git-workflow.md, such as `feat/`, `fix/`, or `chore/`, followed by a short kebab-case description of the change.
- Never use `wip/`, `claude/` or a generated name. Rename such a branch (`git branch -m <new-name>`) before the first push.
- Name the pull request branch and title from the change itself. The PR title follows Conventional Commits.
- Write all repository content in English: code, comments, commit messages, branch names, PR titles and bodies, documentation, and environment templates.
- CI runs on `pull_request` only. Do not add a `push` trigger for `main`, because it repeats the checks that already ran on the pull request.
- Do not add a `Co-authored-by` or `Generated with` line to a commit message or a pull request body. A hook blocks such a command, and CI rejects it.
- Write commit messages in English using Conventional Commits. Keep each commit to one logical change, and stage files by path, not with `git add .`.
- Review `git diff --staged` before every commit.
- Do not amend, rebase, reset, or force-push commits that have been pushed.
- Do not delete branches or tags unless the user asks for that specific deletion.
- Do not change `.claude/settings.json` or other settings files unless the user asks.
