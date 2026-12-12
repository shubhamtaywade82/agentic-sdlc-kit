# NEMESIS-010: Chaos/resume harness — application recovery + interruption proofs (T1.5k)

## Overview

Close the kit half of T1.5: the application workflow gains the same
controlled recovery its checkpoint was built for (corrupt main restored
from the verified checkpoint, corrupt bytes archived, refusal without
one), and the chaos/resume proofs pin the interruption semantics: an
interrupted run resumes from its exact checkpoint, a newer authoritative
file is never rolled back to an older checkpoint, and a killed phase
attempt leaves the phase exactly where it was.

## Problem

NEMESIS-004 gave the application store a digest-verified checkpoint and
deferred recovery to this row. Without `recoverApplicationWorkflow`, a
corrupt application-workflow.json has no controlled path back — the
opposite of what its checkpoint exists for. And the interruption
semantics of the TDD store are implicit: nothing proves that a deleted
checkpoint (interrupted save) heals on the next save, that a stale
checkpoint never shadows a newer main file, or that a failed phase
attempt resumes at the exact phase.

## Scope

### In Scope

- `application/persistence.ts`: `recoverApplicationWorkflow` — healthy
  main returns as-is; corrupt/truncated main with a digest-verified
  checkpoint is restored (corrupt bytes archived, state re-written from
  the checkpoint); corrupt with no valid checkpoint refuses and
  overwrites nothing.
- Chaos/resume proofs in `recovery.resume.test.ts`: interrupted save
  (checkpoint missing) heals; stale checkpoint never rolls back a newer
  main; a failed phase attempt leaves the phase intact and resumes
  exactly; application-store recovery and refusal.

### Out of Scope

- Host-side hook-crash injection (T1.5m, mods row).
- The `.ai-kit` relocation question (CD-03 record already published).
- SQLite storage (deferred by ADR-0046).
- The TDD store's recovery behavior (merged Phase 1; only re-proved).

## Actors

- Operator: invokes recovery when the state is corrupt.
- Persistence writer: archives, restores, refuses.
- The run itself: resumes at its exact recorded phase.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Controlled recovery shape | reuse (mirror) | `packages/core/src/workflows/tdd-run-recovery.ts:1-40` |
| Checkpoint writer/reader | reuse | `packages/core/src/workflows/tdd-run-checkpoint.ts:52-89` |
| Application persistence | extend | `packages/core/src/workflows/application/persistence.ts:27-70` |
| Recovery test fixtures | reuse | `packages/core/src/workflows/recovery.resume.test.ts:1-120` |

## Functional Requirements

- FR-001: A healthy application state returns from recovery unchanged,
  with no archive written.
- FR-002: A corrupt/truncated application main file with a
  digest-verified checkpoint is restored from the checkpoint; the
  corrupt bytes are archived beside it; the checkpoint is refreshed.
- FR-003: A corrupt main with a missing or invalid checkpoint refuses;
  no file is created or overwritten by the refusal.
- FR-004: A missing main is "no state found" (start a workflow), not a
  recovery.
- FR-005: A TDD run whose checkpoint was lost (interrupted save) still
  loads from its main file; the next save re-checkpoints.
- FR-006: A stale checkpoint (from an earlier save) never shadows a
  newer main file: loads report the main's phase.
- FR-007: A phase attempt that fails (interruption) leaves the task's
  phase and records unchanged; the next attempt resumes the same phase.

## Non-Functional Requirements

- NFR-001: Recovery performs no writes when it refuses.
- NFR-002: Existing recovery/persistence tests stay green.
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: `recovery.resume.test.ts` (application cases) proves:
  healthy passthrough, corrupt+checkpoint restore with archive,
  corrupt+no-checkpoint refusal with nothing overwritten, missing-main
  is not recovery.
- ACC-002: `recovery.resume.test.ts` (interruption cases) proves:
  checkpoint loss heals on the next save, a stale checkpoint never
  rolls back a newer main, and a failed phase attempt resumes at the
  exact phase.

## Edge Cases

- A checkpoint belonging to a different shape (schema mismatch) is
  invalid, not data.
- Two successive recoveries: the second finds a healthy state.
- The archive name must not collide on quick successive recoveries
  (timestamped).
- A corrupt main and corrupt checkpoint both present: refusal (no
  partial trust).

## Dependencies

- Application checkpoints (merged #294), TDD store recovery (Phase 1).
- The persistence shape (merged, application-persistence.ts).

## Risks

- RISK-001 (low): Recovery writing the restored state could collide
  with a concurrent save — the atomic tmp+rename pattern already
  covers it, and recovery is an operator action, not a hot path.
- RISK-002 (low): The archive could be mistaken for state by loaders —
  the `.corrupt-` suffix and different extension make it inert.

## Open Questions

- Q-001: None — the TDD store's recovery (merged) is the template.
