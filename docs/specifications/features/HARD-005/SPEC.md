# HARD-005: Serialized Journal Locking, Execution-Store Corrupt Protection, and Worktree Preflight

## Overview

Implement Phase 1 persistence and safety hardening (`P1-01`, `P1-02`, `P1-03`, `P1-04`, `P1-07`): serialize concurrent journal appends with an atomic lockfile, distinguish missing vs corrupted execution records in `execution-store.ts` and `AgentGateway`, replace fixed `.tmp` in `saveExecution` with `randomUUID()`, and enforce dirty-working-tree preflight in `createWorktreeWorkspace`.

## Problem

1. Concurrent `appendJournalEvent` calls read the same tail sequence and fork the hash chain (`seq`/`prevHash` collision).
2. `saveExecution` writes to a fixed `.tmp` filename, and `loadExecution` collapses malformed JSON into `undefined`, letting `gateway.start()` silently overwrite corrupted execution records.
3. `createWorktreeWorkspace` branches from `HEAD` without checking `git status --porcelain --untracked-files=all`, silently excluding uncommitted developer changes.

## Scope

### In Scope
- Add atomic `wx` lockfile serialization (with stale-lock recovery) around `appendJournalEvent` in `packages/core/src/workflows/journal.ts`, tested concurrently in `journal.test.ts`.
- Add `readExecution` (`found` | `missing` | `corrupt`), strict runtime shape checks, and `randomUUID()` temp writes in `packages/cli/src/application/agent/execution-store.ts`, wired into `gateway.ts` (`startValidated`, `resume`, `cancel`) with regression tests in `gateway.test.ts`.
- Enforce dirty-working-tree preflight in `createWorktreeWorkspace` (`packages/cli/src/application/agent/workspace.ts`) with optional `{ allowDirty: true }` escape hatch and regression tests in `workspace.test.ts`.

### Out of Scope
- OS-level container isolation (`P1-08`) and external journal anchoring (`P1-06`).

## Actors

- JournalWriter: serializes multi-writer appends cleanly
- AgentGateway: refuses overwriting corrupted execution records
- WorkspaceManager: refuses dirty repos by default before creating worktrees

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Hash-chained journal append | extend | `packages/core/src/workflows/journal.ts:122-166` |
| Execution record persistence | extend | `packages/cli/src/application/agent/execution-store.ts:97-128` |
| Gateway start/resume/cancel | extend | `packages/cli/src/application/agent/gateway.ts:186-315` |
| Git worktree manager | extend | `packages/cli/src/application/agent/workspace.ts:67-112` |

## Functional Requirements

- FR-001: Acquire a per-journal exclusive lockfile before `readTail` + `appendFile`, reclaiming stale locks and releasing cleanly in `finally`.
- FR-002: Distinguish missing (`ENOENT`) vs corrupt execution JSON in `readExecution` and block `gateway.start()`/`resume()`/`cancel()` from discarding corrupted records.
- FR-003: Reject `createWorktreeWorkspace` with `CONTRACT_INVALID` when `git status --porcelain --untracked-files=all` is non-empty unless `allowDirty: true` is passed.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.

## Acceptance Criteria

- ACC-001: Six concurrent `appendJournalEvent` calls on the same `featureId` produce an unbroken 6-event hash chain passing `verifyJournal`.
- ACC-002: A corrupted `<executionId>.json` causes `gateway.start()`, `resume()`, and `cancel()` to fail closed with `CONTRACT_INVALID` without overwriting disk bytes.
- ACC-003: `createWorktreeWorkspace` fails closed when tracked edits or untracked files exist and succeeds when clean or `{ allowDirty: true }`.

## Edge Cases

- Stale `.lock` files older than the stale timeout are automatically reclaimed.
- Gitignored runtime files (`.ai-kit/state/`, `.ai-kit/journal/`) do not dirty `git status --porcelain --untracked-files=all`.

## Dependencies

- `HARD-001`..`HARD-004` + `BUG-002`.

## Risks

- RISK-001 (low): Existing tests creating worktrees in dirty repos would fail unless committed; verified `buildOrchestrationFixture` and `workspace.test.ts` commit first.

## Open Questions

- Q-001: None (directly implements `P1-01`, `P1-02`, `P1-03`, `P1-04`, `P1-07`).
