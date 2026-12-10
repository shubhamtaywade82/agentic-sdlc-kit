# HARD-004: Recursive Journal Redaction, Corrupt-State Preservation, Atomic Temp Writes, and AGENTS Toolchain Sync

## Overview

Address high-priority P1 persistence and security findings (`P1-02`, `P1-04`, `P1-05`) and `AGENTS.md` dependency alignment (`P4-02`): recursively redact nested journal payload values, refuse overwriting corrupt TDD run-state files in `startFeatureRun`, use unique temporary filenames for atomic writes, and update stale TypeScript/Vitest versions in `AGENTS.md`.

## Problem

1. `redactPayload` in `packages/core/src/workflows/journal.ts` only inspects top-level strings; secrets nested inside objects or arrays pass unredacted.
2. `loadFeatureRunState` collapses `SyntaxError`/I/O failures into a missing-state error, allowing `startFeatureRun` to overwrite corrupted evidence files; `saveFeatureRunState` and `saveOrchestrationState` also write to a fixed `.tmp` filename.
3. `AGENTS.md` still lists `TypeScript ~5.9` and `Vitest 2.1`, whereas root `package.json` pins `typescript ^6.0.3` and `vitest ^5.1.2`.

## Scope

### In Scope
- Implement depth-bounded recursive string redaction across nested plain objects and arrays in `packages/core/src/workflows/journal.ts`.
- Distinguish `ENOENT` vs corrupt/unreadable run-state files in `packages/core/src/workflows/tdd-run-store.ts` and block overwrites in `packages/core/src/workflows/feature-workflow.ts`.
- Use process/random-unique temp filenames in `saveFeatureRunState` (`tdd-run-store.ts`) and `saveOrchestrationState` (`orchestrator.ts`).
- Sync `AGENTS.md` TypeScript/Vitest versions with root `package.json`.

### Out of Scope
- External journal hash anchoring (`P1-06`) and cross-process flock lockfiles (`P1-03`).

## Actors

- JournalWriter: redacts nested payloads defensively before hashing/persisting
- WorkflowEngine: refuses overwriting corrupt run state files

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Journal payload redaction | extend | `packages/core/src/workflows/journal.ts:85-96` |
| TDD run-state persistence | extend | `packages/core/src/workflows/tdd-run-store.ts:67-109` |
| Feature start workflow | extend | `packages/core/src/workflows/feature-workflow.ts:325-345` |
| Orchestration persistence | extend | `packages/cli/src/application/agent/orchestrator.ts:185-195` |

## Functional Requirements

- FR-001: Redact secrets recursively inside nested objects and arrays up to bounded depth (`12`) in `journal.ts`.
- FR-002: Distinguish missing (`ENOENT`) vs corrupt/unreadable files in `loadFeatureRunState` and refuse overwriting non-`ENOENT`/corrupt files in `startFeatureRun`.
- FR-003: Replace fixed `.tmp` atomic temp names with unique per-write temp names in `saveFeatureRunState` and `saveOrchestrationState`, and align `AGENTS.md` toolchain versions.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.

## Acceptance Criteria

- ACC-001: Tokens inside nested objects and arrays are redacted by `appendJournalEvent`.
- ACC-002: Calling `startFeatureRun` when `.ai-kit/state/feature-runs/<id>.json` contains malformed JSON fails closed without overwriting the corrupt file on disk.

## Edge Cases

- Deep structures exceeding max redaction depth truncate safely without throwing stack overflow.
- Circular references or non-plain values do not crash redaction.

## Dependencies

- `HARD-003` completion.

## Risks

- RISK-001 (low): Canonical hash is computed after redaction, matching existing chain design.

## Open Questions

- Q-001: None (directly addresses `P1-02`, `P1-04`, `P1-05`, `P4-02`).
