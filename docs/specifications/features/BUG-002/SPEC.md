# BUG-002: Preserve Non-Plain Objects in Journal Redaction and Use Crypto UUID Temp Filenames

## Overview

Fix two valid findings from PR #224 `nemesis ci-agent` correctness review: preserve non-plain objects (such as `Date`) during recursive journal payload redaction, and replace `Math.random()` temp-file suffixes with `randomUUID()`.

## Problem

1. **Expected:** `redactValue` in `packages/core/src/workflows/journal.ts` only traverses arrays and plain objects (`Object.prototype` or `null` prototype), leaving `Date` and non-plain objects intact rather than turning them into `{}`; `saveFeatureRunState` and `saveOrchestrationState` generate unique temp names via `randomUUID()`.
2. **Actual:** `redactValue` inspects `Object.entries(value)` for any non-array object, converting `new Date(...)` into `{}` (`Object.entries(date)` is empty), and temp filenames rely on `Math.random().toString(36).slice(2)` which can produce `""` when `Math.random()` returns `0`.

## Scope

### In Scope
- Guard `redactValue` with `isPlainRecord(value)` in `packages/core/src/workflows/journal.ts`.
- Add `Date` preservation assertion alongside nested secret redaction in `packages/core/src/workflows/journal.test.ts`.
- Use `randomUUID()` for atomic temp filenames in `packages/core/src/workflows/tdd-run-store.ts` and `packages/cli/src/application/agent/orchestrator.ts`.

### Out of Scope
- False-positive `WRITE_TOOLS` warning in `permission-config.ts` (`WRITE_TOOLS` is defined at line 109).

## Actors

- JournalWriter: redacts strings recursively while preserving `Date` payloads
- StateStore: writes temp files using collision-free UUID suffixes

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Recursive journal redaction | extend | `packages/core/src/workflows/journal.ts:85-115` |
| TDD run-state atomic write | extend | `packages/core/src/workflows/tdd-run-store.ts:1-85` |
| Orchestration atomic write | extend | `packages/cli/src/application/agent/orchestrator.ts:190-200` |

## Functional Requirements

- FR-001: Preserve `Date` and non-plain object instances in `redactPayload` without altering existing recursive redaction of nested arrays and plain objects.
- FR-002: Use `randomUUID()` from `node:crypto` for temp file names in `saveFeatureRunState` and `saveOrchestrationState`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.

## Acceptance Criteria

- ACC-001: `appendJournalEvent` with `{ when: new Date('2026-01-01T00:00:00.000Z'), nested: { token } }` persists `when` as `'2026-01-01T00:00:00.000Z'` (never `{}`) while still redacting `nested.token`.

## Edge Cases

- Null-prototype objects (`Object.create(null)`) are still treated as plain records and recursively redacted.

## Dependencies

- `HARD-004`.

## Risks

- RISK-001 (low): Minimal targeted fix; JSON/canonicalize already serializes `Date` via `.toJSON()`.

## Open Questions

- Q-001: None (verified directly from PR #224 `nemesis ci-agent` output).
