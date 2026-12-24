# How to work

## Reading

- Pick the app first, and search only inside it unless the task crosses apps.
- Search with `rg` before opening a file, then read the matching line range.
- Run `git diff --stat` before reading a diff, and read only the files the task needs.
- Do not dump a large file with `cat` or `sed`, or loop over many files to print them.

## Secrets

- `apps/server/.env.local` holds secrets. Do not print its values; read variable names only.

## Process

- Small work (one obvious change, no contract, schema or permission change): do it.
- Large work: write a plan and wait for approval. Then do one small slice at a time, report what was checked, and wait.
