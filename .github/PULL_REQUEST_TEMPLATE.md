<!--
Thanks for the PR! Fill out each section so reviewers can move quickly.
Delete sections that don't apply to your change.
-->

## Summary

<!-- One paragraph: what does this change do, and why? -->

Closes #

## Changes

- [ ] User-facing (UI/UX)
- [ ] API surface
- [ ] Database schema (please add a migration)
- [ ] Build / tooling / CI
- [ ] Docs only

## Screenshots / video

<!-- For UI changes: before/after screenshots or a short screen capture. -->

## Test plan

<!-- How did you verify this? Steps a reviewer can repeat locally. -->

```
bun run typecheck
bun run build
bun run dev
# 1. ...
# 2. ...
```

## Checklist

- [ ] `bun run typecheck` passes
- [ ] `bun run build` passes
- [ ] I tested the change end-to-end against a real Drive
- [ ] I updated [CHANGELOG.md](../CHANGELOG.md) under `## [Unreleased]`
- [ ] I updated [README.md](../README.md) / [ROADMAP.md](../ROADMAP.md) if
      this changes user-facing behavior or roadmap items
- [ ] No secrets or tokens in the diff
- [ ] If this changes the schema, the migration is additive and safe

## Notes for reviewers

<!-- Anything subtle? Tradeoffs you weighed? Areas you're unsure about? -->
