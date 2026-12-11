# Git workflow for Claude

The full workflow, including branch and commit conventions, is in [docs/git-workflow.md](../../docs/git-workflow.md). This file lists only the rules Claude must follow when acting on the repository.

- Do not commit, push, merge, tag, create a release, or open a pull request unless the user asks for that action in the current request.
- Approval from an earlier request does not carry over to a new one.
- Before changing files, check `git status` and the current branch. Do not overwrite or discard uncommitted changes that are not part of the task.
- Do not switch branches while there are uncommitted changes that could be affected.
- Name new branches with a type prefix from docs/git-workflow.md, such as `feat/`, `fix/`, or `chore/`.
- Write commit messages in English using Conventional Commits. Keep each commit to one logical change, and stage files by path, not with `git add .`.
- Review `git diff --staged` before every commit.
- Do not amend, rebase, reset, or force-push commits that have been pushed.
- Do not delete branches, worktrees, or tags unless the user asks for that specific deletion.
- Do not change `.claude/settings.json` or other settings files unless the user asks.
