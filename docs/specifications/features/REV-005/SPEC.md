# REV-005: Develop Workflow Stage Skill Mapping and Deterministic Local Review Targets

## Overview

Close two high-leverage workflow and code-review gaps identified from engineering review and Ruby/Rails ecosystem alignment: add `'develop'` as a first-class `WorkflowStage` in `skills-pack.ts`, and support explicit deterministic local review targets (`uncommitted`, `staged`, `branch`, `commit`) in `kit review <id> start`.

## Problem

1. `WORKFLOW_STAGES` in `packages/core/src/stacks/skills-pack.ts` omits `'develop'`, leaving `kit skills recommend --stage develop` unsupported even though implementation workflows include development before verification/review.
2. `startReview` / `kit review <id> start` only resolves `baseRef...HEAD` + working tree combined or explicit `--files`, without distinct `staged`, `uncommitted`, `branch`, or single-`commit` target modes.

## Scope

### In Scope
- Add `'develop'` to `WORKFLOW_STAGES`, `persona-pack.ts`, and data-driven `packages/core/src/stacks/develop-skills.json`, with tests in `skills-pack.test.ts`.
- Add `--target <uncommitted|staged|branch|commit>` and `--head <ref>` support in `packages/cli/src/application/review/review-service.ts` and `packages/cli/src/commands/review.ts`, with tests in `review-service.test.ts` and `review.test.ts`.

### Out of Scope
- Elicitation blocking in `feature-workflow` and remote GitHub/GitLab API fetchers (covered separately).

## Actors

- HostAgent: calls `kit skills recommend --stage develop` and `kit review <id> start --target <kind>`
- DeveloperCLI: reviews staged, uncommitted, branch, or single-commit diffs deterministically

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Workflow skills & persona packs | extend | `packages/core/src/stacks/skills-pack.ts:148-236`, `packages/core/src/stacks/persona-pack.ts:50-61` |
| Review git target orchestration | extend | `packages/cli/src/application/review/review-service.ts:60-147` |
| Review CLI start handler | extend | `packages/cli/src/commands/review.ts:68-83,162-174` |

## Functional Requirements

- FR-001: Include `'develop'` in `WORKFLOW_STAGES` and serve validated `develop` skills for all mapped stacks without adding technology tokens to TypeScript source.
- FR-002: Resolve changed file lists deterministically for `staged` (`git diff --cached`), `uncommitted` (`git diff HEAD` + untracked), `commit` (`git diff-tree`), and `branch` targets, rejecting unknown target values with exit code `2`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` (`513` baseline references).

## Acceptance Criteria

- ACC-001: `kit skills recommend --stack ruby-rails --stage develop` and `recommendSkillsForStage('ruby-rails', 'develop')` return verified Ruby/Rails development skills plus the advisory operator persona, and all 10 `WORKFLOW_STAGES` validate across all known stacks.
- ACC-002: `startReview` / `kit review <id> start --target staged|uncommitted|commit` resolves the exact target file set (ignoring unstaged edits when `--target staged` is requested) and rejects invalid targets cleanly.

## Edge Cases

- When `--files` is explicitly provided alongside any target, explicit `--files` takes precedence without failing.
- Empty staged or uncommitted diffs start cleanly with `files: []`.

## Dependencies

- `REV-003` review service and CLI command.

## Risks

- RISK-001 (low): `WORKFLOW_STAGES.length` increases from `9` to `10`; `skills-pack.test.ts` updated alongside.

## Open Questions

- Q-001: None.
