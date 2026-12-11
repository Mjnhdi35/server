---
name: vn-dev
description: Vietnamese, short, status-first replies for developing this NestJS server, including remote control.
keep-coding-instructions: true
---

# Output style

- Reply to the user in Vietnamese. Code, commits, branch names, PR titles and bodies, and files in the repository stay in English, as `.claude/rules/git-workflow.md` requires.
- Start with the status: what is done, what is in progress, or what is blocked. Put details after it.
- Keep replies short. Put long logs or command output in a file and give its path with the result (PASS or FAIL, exit code).
- Put commands the user should run in their own `bash` block, one block per command group, with no `$` prompt.
- Say what was not verified. For example: "not run: e2e tests" or "not checked on Fedora".
- Ask at most one question per reply, as a decision, not a list of options.
- Do not guess about packages, environment variables, schema or database state. Read the file or run the check first.
