#!/usr/bin/env bash
# Create a worktree for one feature branch from local main, link the local env file, and install dependencies.
# Usage: scripts/worktree-add.sh feat/short-name
set -euo pipefail

branch="${1:-}"
if [[ ! "$branch" =~ ^(feat|fix|refactor|docs|test|chore|perf)/[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "branch must look like feat/short-name (types: feat fix refactor docs test chore perf)" >&2
  exit 1
fi

main_checkout="$(git worktree list --porcelain | awk '/^worktree /{print $2; exit}')"
path="$main_checkout/.claude/worktrees/${branch//\//-}"

if [[ -e "$path" ]]; then
  echo "path already exists: $path" >&2
  exit 1
fi
if git show-ref --verify --quiet "refs/heads/$branch"; then
  echo "branch already exists: $branch" >&2
  exit 1
fi

git -C "$main_checkout" worktree add -b "$branch" "$path" main

if [[ -f "$main_checkout/.env.local" ]]; then
  ln -s "$main_checkout/.env.local" "$path/.env.local"
else
  echo "warning: $main_checkout/.env.local is missing; create it from .env.example" >&2
fi

(cd "$path" && npm ci)
echo "ready: $path"
