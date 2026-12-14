# NEMESIS-004: State-machine table legality + checkpoints (T2.2)

## Overview

Close the T2.2 row: publish the ST-* state mapping (the 10 application
stages against the 13-state SPEC table), consolidate the transition-table
legality proofs into `workflow.transitions.test.ts`, and give the
application workflow the same digest-verified checkpoint on every save
that the TDD run store has had since Phase 1.

## Problem

ADR-0046 deferred the full 13-state table to T2.2; the mapping record
still does not exist, so stage names and ST-* ids cannot be cross-checked
in reviews. Transition legality is proven only in scattered gate tests,
not under the proving-test name the program requires. And
`saveApplicationWorkflow` writes the state atomically but without a
checkpoint, so a corrupt application-workflow file has no controlled
recovery evidence — violating §6.3 rule 5 ("every transition writes a
checkpoint before the next step executes").

## Scope

### In Scope

- `docs/architecture/NEMESIS_STATE_MODEL.md`: the ST-01..ST-12 mapping
  onto the 10 existing stages (per ADR-0046), the BLOCKED/FAILED/CANCELLED
  status mapping, and which §6.2 rows are live today.
- `workflow.transitions.test.ts`: table-legality proofs — every legal
  mapped row works; every illegal transition is impossible.
- Application-workflow checkpoints: `saveApplicationWorkflow` writes a
  digest-verified checkpoint beside the state file (shared writer with
  the TDD store; no second checkpoint implementation).

### Out of Scope

- Application-store controlled recovery (that is the T1.5k chaos/resume
  row, which will reuse the checkpoint added here).
- Renaming the 10 stages to ST-* identifiers (additive mapping only).
- Modes (M-*) state subsets (SPEC §14) — later rows.
- Any changes to the TDD run store's checkpoint behavior.

## Actors

- Workflow engine: enforces the transition table.
- Persistence writer: writes state + checkpoint atomically per save.
- Reviewer: reads the mapping record and the legality proofs.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| TDD checkpoint writer/reader | extend (generalize the digest half) | `packages/core/src/workflows/tdd-run-checkpoint.ts:35-66` |
| Application persistence save | extend | `packages/core/src/workflows/application/persistence.ts:27-58` |
| Transition table enforcement | reuse | `packages/contracts/src/application/application-transitions.ts`, `transitions.ts:172-186` |
| Existing gate/legality fixtures | reuse | `packages/core/src/workflows/application/transitions.test.ts:1-40` |
| Doc-record test pattern | reuse | `packages/core/src/control-plane-program.test.ts:1-20` |

## Functional Requirements

- FR-001: The mapping record names every ST-01..ST-12 state and maps each
  to a current stage (or records it as folded into one, per ADR-0046),
  and maps BLOCKED/FAILED/CANCELLED to the status enum.
- FR-002: `workflow.transitions.test.ts` proves: start is the only
  entry; each §6.2 row that exists today advances with its gate; advance
  from the last stage, complete from a non-release stage, revise forward,
  and every transition from a terminal status are impossible.
- FR-003: `saveApplicationWorkflow` writes `application-workflow.json`
  and a `application-workflow.json.checkpoint` whose digest verifies its
  state; the checkpoint exists after every save (the changeLog grows by
  one per save, so every transition = one checkpointed save).
- FR-004: The checkpoint writer is shared with the TDD store (one
  implementation, ENF-consistent), with the TDD reader keeping its
  feature-id and chain checks.

## Non-Functional Requirements

- NFR-001: The TDD store's checkpoint tests stay green untouched.
- NFR-002: Contracts package gains nothing (checkpointing is core I/O).
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: The state-model record exists, names all 12 workflow states,
  and the program-records test proves its anchors.
- ACC-002: `workflow.transitions.test.ts` proves every legal mapped row
  and refuses every illegal one (blocked persists the stage; resume
  re-evaluates the same gate).
- ACC-003: `persistence.checkpoint.test.ts` proves a save writes a
  digest-verifying checkpoint and that the checkpoint detects an edited
  state.

## Edge Cases

- A save with an unwritable checkpoint target fails the save (fail
  closed — a transition without a checkpoint must not land).
- The checkpoint records the state AFTER the changeLog entry is appended
  (the checkpoint mirrors what the authoritative file contains).
- An edited checkpoint (digest mismatch) reads as corrupt, never as a
  fresh state.

## Dependencies

- Phase 1 fail-closed transitions and TDD checkpoints (merged).
- NEMESIS-003 (merged via #293) for the intake contract in fixtures.

## Risks

- RISK-001 (low): Generalizing the checkpoint writer touches merged
  Phase 1 code; its dedicated tests guard behavior.
- RISK-002 (low): The mapping doc could drift from the code — the
  program-records test anchors it.

## Open Questions

- Q-001: None — ADR-0046 fixed the 10-stage mapping strategy.
