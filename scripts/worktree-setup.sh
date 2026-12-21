#!/usr/bin/env bash
# Creates a worktree from main and links apps/server/.env.local into it. It never installs
# dependencies: pnpm links node_modules to paths inside its own checkout, so the user runs
# `pnpm install --frozen-lockfile` at the worktree root.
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

if [[ ! -f "$main_root/apps/server/.env.local" ]]; then
  echo "error: $main_root/apps/server/.env.local is missing. Create it in the main checkout first; this script does not create it." >&2
  exit 1
fi


run() {
  if [[ "$dry_run" == true ]]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

run git -C "$main_root" worktree add -b "$branch" "$target" main
run ln -s "$main_root/apps/server/.env.local" "$target/apps/server/.env.local"

echo "Install dependencies yourself at the worktree root:"
echo "  cd $target && pnpm install --frozen-lockfile"

if [[ "$dry_run" == true ]]; then
  echo "dry run finished; nothing was created."
else
  echo "worktree ready: $target"
fi
