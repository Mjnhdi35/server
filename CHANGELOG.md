# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- GitHub Actions CI workflow that runs lint, unit tests, end-to-end tests, and build
  on Node.js 26 for pushes and pull requests to `main`.
- Pull request template with Summary, Changes, Testing, Risks, and Checklist sections.
- Git workflow guide in `docs/git-workflow.md`.
- This changelog.

### Changed

- Protected `main` with a ruleset that requires a pull request and passing CI.
- Rewrote `README.md` for this project, replacing the NestJS starter template text.

### Fixed

- Unit and end-to-end Vitest configurations now skip `.claude/`, so source copies in
  local Claude Code worktrees are not tested twice.

No release has been tagged yet. The starting point is the NestJS application skeleton
(`9bfffec`), which has a sample `GET /` endpoint, a unit test, and an end-to-end test.
