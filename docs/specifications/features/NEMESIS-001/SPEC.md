# NEMESIS-001: Phase 1 control-plane foundations

## Overview

Adopt the NEMESIS v1.0.0 control-plane specification in the kit and close
the Phase 1 gaps that make workflow transitions trustworthy: fail-closed
gates, evidence bound to the code it judged, and checkpointed state that
recovers instead of silently resetting.

## Problem

The kit currently has stage preconditions and evidence chains, but the
application workflow's stage validator is not called by its transitions,
evidence is not bound to a commit or diff, and a corrupt run-state file is
not handled through an explicit recovery path. A caller can therefore
advance without the gate the specification requires, and a stale or
tampered artifact can be mistaken for current proof.

## Scope

### In Scope

- Land the canonical NEMESIS v1.0.0 specification and the conformance ADR
  in the kit, with a digest that other repositories can pin.
- Make application transitions fail closed: a missing or invalid gate, or
  an incomplete target-stage context, produces `blocked` and does not move
  the stage.
- Bind feature-run evidence to `head_sha` and the canonical diff
  fingerprint; treat evidence from another commit or diff as stale and
  deny G-VERIFY.
- Write and verify a checkpoint on every transition, and recover corrupt
  or interrupted run state through a controlled path.

### Out of Scope

- The Claude Code eight-route policy coverage (NEMESIS T1.2, mods).
- CI/local release command parity (NEMESIS T1.3, ci-agent).
- Replacing the atomic JSON store with SQLite (deferred by ADR-0046).
- The full 13-state `ST-*` table and state renames (NEMESIS T2.2).
- Long-running orchestration (Nexum) and durable memory (memory-kit).

## Actors

- Workflow engine: evaluates gates and transitions.
- Agent or operator: supplies gate results and stage context.
- Reviewer: reads the evidence chain and recovery outcome.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Application stage requirements | reuse | `packages/core/src/workflows/application/validators.ts:82-100` |
| Application state machine | extend | `packages/core/src/workflows/application/transitions.ts:41-172` |
| Feature run persistence + hash chain | extend | `packages/core/src/workflows/tdd-run-store.ts:1-180` |
| Evidence identity | extend | `packages/core/src/workflows/feature-workflow.ts:219-240` |
| State root resolution | reuse | `packages/core/src/workflows/state-root.ts` |
| Acceptance-contract gate | reuse | `packages/core/src/acceptance-contracts/gate.ts` |

## Functional Requirements

- FR-001: A transition that crosses a NEMESIS gate must receive a schema-valid PASS result for every required gate; otherwise the run becomes `blocked` with the required gate IDs recorded.
- FR-002: `resume` must re-evaluate the exact gates that blocked the run and must not move the stage without them.
- FR-003: A forward transition must validate the context of the stage being entered; an incomplete context blocks the transition.
- FR-004: Evidence must carry `head_sha` and a canonical `diff_fingerprint`, and evidence whose fingerprint does not match the current diff must not satisfy G-VERIFY.
- FR-005: Loading run state must verify its hash chain and checkpoint; corruption must produce a controlled recovery result, never a silent reset.
- FR-006: The canonical specification and ADR-0046 must be present and pinned by digest.

## Non-Functional Requirements

- NFR-001: `packages/core` stays runtime-independent; no `node:sqlite` or filesystem-specific SQLite dependency is added.
- NFR-002: Existing v1/v2 run-state files remain readable.
- NFR-003: The full `pnpm run verify` and the kit's constitution remain green.

## Acceptance Criteria

- ACC-001: `gate.missing.test.ts` proves start, advance, multi-gate, and resume paths block without their gates and never move the stage.
- ACC-002: `gate.invalid.test.ts` proves wrong-gate, BLOCKED-verdict, evidence-free, unparseable-timestamp, and incomplete-context results block, while valid gates plus context advance.
- ACC-003: `evidence.staleness.test.ts` proves evidence from another `head_sha` or diff fingerprint cannot satisfy completion.
- ACC-004: `state.recovery.test.ts` proves a corrupt or truncated run state yields a controlled recovery result and is not overwritten.
- ACC-005: The repository contains `docs/architecture/NEMESIS_SPEC.md` with SHA-256 `a6fbf11e7dfe681a11b9559a8418144eae34e52be510541c7cc65893bc665595` and `docs/adr/ADR-0046-nemesis-control-plane-conformance.md`.

## Edge Cases

- A manual `block` has no gate; `resume` from it must remain possible.
- A gate list that contains some, but not all, required gates blocks.
- A gate PASS with an empty evidence array is invalid.
- A run-state file that is syntactically valid JSON but has a broken chain is treated as corrupt.
- Old evidence without the new fields is stale for new completion, not rewritten.

## Dependencies

- `packages/contracts` gate result and state schemas.
- `packages/core` application transitions and TDD run store.
- The canonical NEMESIS spec text.

## Risks

- RISK-001 (medium): Changing the transition signature affects tests and any future caller; the options object keeps the change additive.
- RISK-002 (medium): Evidence schema growth can break readers; the run-state schema gains a version and keeps v1/v2 readers.
- RISK-003 (low): Gate-to-stage mapping can drift from the spec; ADR-0046 records the mapping and the tests name each gate.

## Open Questions

- Q-001: None. Persistence, state mapping, and the mods boundary are decided in ADR-0046.
