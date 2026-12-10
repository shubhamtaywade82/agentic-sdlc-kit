# REV-001: First-Class Review Contracts, State Machine, and Next Protocol

## Overview

Promote code review to a first-class, evidence-gated workflow mode (`review`) alongside `feature`, `fix`, and `refactor` across `@agentic-sdlc-kit/contracts` and `@agentic-sdlc-kit/core`.

## Problem

`workflows/review/workflow.yaml` is declarative only, `WorkflowModeSchema` omits `review`, and `kit feature` / `kit next --json` have no persisted review state, findings contract, or optional review completion gate.

## Scope

### In Scope
- Add `review` workflow mode, `review.*` next-action states, `review.*` journal event kinds, `kit_review_*` agent-tool schemas, and `ReviewFindingSchema` / `ReviewReportSchema` / `ReviewRunStateSchema` in `packages/contracts`.
- Add optional `review` settings (`required: false` default, `blockOn`, `scanners`) to `ProjectProfileSchema` and strict YAML parsing/serialization in `packages/core`.
- Implement persisted review run store, deterministic Markdown/JSON report formatter, and evidence-gated `review-workflow` state machine in `packages/core`.
- Extend `kit next` protocol and `finalizeFeatureRun` (opt-in `profile.review.required === true`) in `packages/core`.

### Out of Scope
- Deterministic CLI scanner runners and `kit review` CLI command (covered in `REV-002` and `REV-003`).
- Ruby/Rails stack pack enrichment and external MCP catalog entries (covered in `REV-004`).

## Actors

- Developer: human reviewer or author issuing waivers or verifying completion
- HostAgent: AI coding host driving `kit next --json` and `kit_review_*` tools

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Workflow mode & next-action contracts | extend | `packages/contracts/src/workflow/workflow.ts:15`, `packages/contracts/src/workflow/next-action.ts:35` |
| Hash-chained journal events | reuse | `packages/contracts/src/observer/journal.ts:34`, `packages/core/src/workflows/journal.ts:97` |
| Atomic state store & ID validation | reuse | `packages/core/src/workflows/tdd-run-store.ts:51-79` |
| Project profile YAML section parsing | compose | `packages/core/src/project-profile/code-intelligence-section.ts:23-61` |
| Feature finalize gating | extend | `packages/core/src/workflows/feature-workflow.ts:637-713` |

## Functional Requirements

- FR-001: Validate `ReviewFinding` records with two-axis (`standards` | `specification`) classification, `P0..P3, Nit` severity, `confirmed | hypothesis | rejected` adjudication, `open | fixed | waived` disposition, and mandatory human waiver reason when waived.
- FR-002: Enforce `review-workflow` transitions (`start` -> `collect` -> `analyze` -> `resolve` -> `verify`) failing closed on stale git revision or open blocking findings (`P0`, `P1` by default).
- FR-003: Expose `computeReviewNextAction` for `kit next --json` and optionally gate `finalizeFeatureRun` when `profile.review.required === true`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` (`contracts` imports nothing; `core` imports only `contracts`) and `scripts/check-tech-neutrality.ts` (zero new technology tokens in `core`).
- NFR-002: Keep all functions <= 30 lines, files <= 300 lines, nesting <= 3 levels, and parameters <= 4.

## Acceptance Criteria

- ACC-001: `ReviewFindingSchema` rejects `disposition: 'waived'` without `waiverReason` (>= 5 chars) and `waivedBy`, and rejects non-relative traversal paths.
- ACC-002: `ProjectProfileSchema` and `parseProfileYaml`/`serializeProfileToYaml` round-trip the optional `review` section strictly and default `required` to `false`.
- ACC-003: `review-workflow` refuses `verify` when an open confirmed `P0`/`P1` finding exists or when current revision mismatches pinned revision, and writes hash-chained journal events + JSON/Markdown report on pass.
- ACC-004: `computeReviewNextAction` returns bounded `NextAction` steps (`review.start`, `review.collect`, `review.analyze`, `review.resolve`, `review.verify`, `run.completed`).
- ACC-005: `finalizeFeatureRun` blocks completion when `profile.review.required === true` and no passed `review.finalized` event exists in the journal.

## Edge Cases

- Missing or malformed `review-runs/<id>.json` fails closed rather than returning `review.start`.
- Findings labeled `hypothesis` or `rejected` never silently block `verify` unless promoted to `confirmed`.

## Dependencies

- `@agentic-sdlc-kit/contracts` built prior to `@agentic-sdlc-kit/core` tests.

## Risks

- RISK-001 (low): Adding `review` to `WorkflowModeSchema` or `NextRequiredActionSchema` could affect exhaustive switch checks in existing callers; verified by full workspace typecheck.

## Open Questions

- Q-001: None; all design questions approved by user prior to execution (resolved)
