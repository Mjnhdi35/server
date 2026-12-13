#!/usr/bin/env bash
# Creates a worktree from main, links .env.local and, when the lock files match, node_modules.
# Never runs npm: the user runs `npm ci` in the new worktree when node_modules is not linked.
set -euo pipefail

usage() {
  echo "usage: scripts/worktree-setup.sh [--dry-run] <short-name> <type/short-name>" >&2
  echo "example: scripts/worktree-setup.sh table-registry feat/table-registry" >&2
  exit 2
}

dry_run=false
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=true
  shift
fi
[[ $# -eq 2 ]] || usage

short_name="$1"
branch="$2"

if [[ ! "$short_name" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "error: short name must be kebab-case: '$short_name'" >&2
  exit 2
fi

branch_pattern='^(feat|fix|refactor|docs|test|chore|perf)/[a-z0-9][a-z0-9-]*$'
if [[ ! "$branch" =~ $branch_pattern ]]; then
  echo "error: branch must start with a type from docs/git-workflow.md and be kebab-case: '$branch'" >&2
  exit 2
fi

main_root="$(git worktree list --porcelain | awk '/^worktree /{ sub(/^worktree /, ""); print; exit }')"
target="$main_root/.claude/worktrees/$short_name"

if [[ -e "$target" || -L "$target" ]]; then
  echo "error: $target already exists" >&2
  exit 1
fi

if git show-ref --verify --quiet "refs/heads/$branch"; then
  echo "error: branch $branch already exists" >&2
  exit 1
fi

if [[ ! -f "$main_root/.env.local" ]]; then
  echo "error: $main_root/.env.local is missing. Create it in the main checkout first; this script does not create it." >&2
  exit 1
fi

link_node_modules=false
if [[ -d "$main_root/node_modules" ]] && cmp -s <(git -C "$main_root" show main:package-lock.json) "$main_root/package-lock.json"; then
  link_node_modules=true
fi

run() {
  if [[ "$dry_run" == true ]]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

run git -C "$main_root" worktree add -b "$branch" "$target" main
run ln -s "$main_root/.env.local" "$target/.env.local"

if [[ "$link_node_modules" == true ]]; then
  run ln -s "$main_root/node_modules" "$target/node_modules"
  echo "node_modules is linked to the main checkout."
else
  echo "node_modules is not linked. Run this yourself inside the new worktree:"
  echo "  cd $target && npm ci"
fi

if [[ "$dry_run" == true ]]; then
  echo "dry run finished; nothing was created."
else
  echo "worktree ready: $target"
fi
