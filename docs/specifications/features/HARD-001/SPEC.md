# HARD-001: Required-Check Verification Rollup and Report Schema Consistency

## Overview

Fix verification report false-positive completion (`P0-03`) by distinguishing required vs optional checks in `CheckSchema` and `rollupReportStatus`, enforcing report status consistency inside `VerificationReportSchema`, and aligning `DryRunVerificationRunner`.

## Problem

1. `rollupReportStatus` currently returns `'passed'` when a passing check (such as a synthetic `architecture` check in `DryRunVerificationRunner`) is paired with `skipped` command checks.
2. `VerificationReportSchema` accepts contradictory reports whose `status` (`'passed'`) conflicts with empty or skipped checks.

## Scope

### In Scope
- Add optional `required?: boolean` (default semantic `true`) to `CheckSchema` in `packages/contracts/src/verification/report.ts`.
- Block `rollupReportStatus` whenever any required check (`required !== false`) is `skipped`.
- Validate in `VerificationReportSchema` via `superRefine` that `status === rollupReportStatus(checks)`.
- Align `DryRunVerificationRunner` (`packages/core/src/verification/runner.ts`) and tests (`report.test.ts`, `runner.test.ts`) so skipped required command checks roll up to `'blocked'`.

### Out of Scope
- Splitting verification/workflow/approval enums across unrelated packages.
- Adding new check runners beyond `DryRunVerificationRunner` and `ProcessVerificationRunner`.

## Actors

- VerificationEngine: computes deterministic verification verdict from checks
- HostAgent: consumes VerificationReport knowing `passed` never masks skipped required checks

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Verification report schema & rollup | extend | `packages/contracts/src/verification/report.ts:23-66` |
| Dry-run verification runner | extend | `packages/core/src/verification/runner.ts:43-89` |
| Process verification runner | reuse | `packages/core/src/verification/process-runner.ts:220-244` |

## Functional Requirements

- FR-001: Treat `CheckSchema.required` as `true` when omitted; only checks with `required: false` may be `skipped` in a `'passed'` report that also has at least one passing check.
- FR-002: Reject any `VerificationReport` in `VerificationReportSchema` whose `status` disagrees with `rollupReportStatus(checks)`.
- FR-003: Ensure `DryRunVerificationRunner` returns `'blocked'` whenever any configured command check is marked `skipped`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.
- NFR-002: Keep modified functions concise and tests deterministic.

## Acceptance Criteria

- ACC-001: `rollupReportStatus([{ id: 'arch', status: 'passed' }, { id: 'tests', status: 'skipped' }])` returns `'blocked'`, whereas explicitly optional `{ id: 'opt', status: 'skipped', required: false }` alongside a passing check returns `'passed'`, and `VerificationReportSchema` rejects mismatched `status`.
- ACC-002: `DryRunVerificationRunner` returns `status: 'blocked'` when configured profile commands are marked `skipped`.

## Edge Cases

- An empty check array `[]` declared as `'passed'` is rejected by `VerificationReportSchema`.
- If every check is `skipped` (even with `required: false`), `rollupReportStatus` still returns `'blocked'`.

## Dependencies

- Existing `packages/contracts` and `packages/core` verification modules.

## Risks

- RISK-001 (low): Existing unit tests asserting `passed + skipped => passed` in `report.test.ts` and `runner.test.ts` must be updated to assert `'blocked'` per `CONTRACTS.md §6`.

## Open Questions

- Q-001: None (directly addresses `P0-03` from senior engineering review).
