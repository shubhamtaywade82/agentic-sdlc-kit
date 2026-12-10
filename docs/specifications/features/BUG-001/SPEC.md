# BUG-001: Harden Review Scanner Parsers, Runner, Service, and CLI Error Boundaries

## Overview

Fix defects identified by the PR #220 `nemesis ci-agent` correctness review in the new review scanner parsers, runner executor/preset guards, review collection options normalization, and `kit review` CLI error boundary.

## Problem

1. **Expected:** Non-numeric or malformed line fields in scanner JSON outputs default safely to `1`; empty `argv` or omitted `preset.stacks` in scanner presets do not throw unhandled exceptions; omitting `runId` when calling `collectReview(root, undefined)` returns a structured `Result` error; and unexpected filesystem/runtime throws in `kit review` subcommands return `{ exitCode: 1, message }` cleanly on `stderr`.
2. **Actual:** `Math.max(1, Number(raw ?? 1))` yields `NaN` on non-numeric strings (e.g. `"bad"`), `defaultExecutor` uses `cmd!`, `isScannerApplicable` accesses `preset.stacks.some` without guarding `Array.isArray`, `normalizeCollectOpts` uses `runIdArg!`, and `reviewCommand.run` has no `try/catch` boundary for unexpected throws.

## Scope

### In Scope
- Add a shared finite line-number helper in `scanner-finding-helpers.ts` and apply it across `parseBrakeman`, `collectRubocopOffenses`, `parseReek`, and `parseEslint` in `scanner-parsers.ts`.
- Guard empty `argv` in `defaultExecutor` and missing `preset.stacks` in `isScannerApplicable` (`scanner-runner.ts`).
- Remove `runIdArg!` non-null assertion and return structured `Errors.contractInvalid` when `runId` is missing/blank in `review-service.ts`.
- Wrap `reviewCommand.run` dispatch in `try/catch` returning clean `CommandResult` errors (`commands/review.ts`).
- Add regression tests in `scanner-parsers.test.ts`, `scanner-runner.test.ts`, `review-service.test.ts`, and `review.test.ts`.

### Out of Scope
- Refactors unrelated to the reported defects.
- False-positive findings already guaranteed by existing code (`blockSeveritiesFor` fallback return, `runReviewScanners` non-Result return type, `ReviewReportSchema` defaults in `finalizeReviewRun`).

## Actors

- ReviewerCLIUser: runs `kit review` subcommands cleanly without unhandled rejections
- ScannerParser: ingests tool JSON outputs safely

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Finding builder helpers | extend | `packages/cli/src/application/review/scanner-finding-helpers.ts:19-73` |
| Scanner JSON parsers | extend | `packages/cli/src/application/review/scanner-parsers.ts:27-218` |
| Bounded scanner runner | extend | `packages/cli/src/application/review/scanner-runner.ts:50-88` |
| Review service orchestration | extend | `packages/cli/src/application/review/review-service.ts:157-180` |
| Review CLI dispatcher | extend | `packages/cli/src/commands/review.ts:176-196` |

## Functional Requirements

- FR-001: Coerce scanner line numbers via a shared finite-integer helper defaulting to `1` when missing, non-numeric, NaN, or `< 1`.
- FR-002: Return a structured failed/skipped `CommandExecution` when `defaultExecutor` receives empty `argv` and treat non-array `preset.stacks` safely as `[]`.
- FR-003: Reject missing/empty `runId` in `collectReview` with `Errors.contractInvalid` instead of `runIdArg!`, and catch unexpected throws in `reviewCommand.run`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.
- NFR-002: Keep all modified functions <= 30 lines, files <= 300 lines, and nesting <= 3 levels.

## Acceptance Criteria

- ACC-001: Non-numeric `line` values in `brakeman`, `rubocop`, `reek`, and `eslint` JSON outputs produce integer line `1` (never `NaN`), empty `argv` in `scanner-runner` returns a structured spawn error rather than throwing, and missing `preset.stacks` evaluates safely as inapplicable.
- ACC-002: Calling `collectReview(root, undefined as unknown as string)` returns `{ ok: false, error.code === 'CONTRACT_INVALID' }` cleanly without throwing, and unexpected thrown errors inside `reviewCommand.run` yield `{ exitCode: 1 }` with `stderr` context rather than an unhandled promise rejection.

## Edge Cases

- Floating-point line numbers (e.g. `4.9`) truncate cleanly via `Math.floor`.
- Empty string `""` for `runId` triggers the same `CONTRACT_INVALID` error as `undefined`.

## Dependencies

- `REV-002` and `REV-003` implementations.

## Risks

- RISK-001 (low): Minimal targeted guards strictly tighten failure handling without altering happy-path behavior.

## Open Questions

- Q-001: None (derived directly from verified PR #220 `nemesis ci-agent` findings).
