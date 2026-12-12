# NEMESIS-007: Impact-based verification selection + recorded red exceptions (T2.5)

## Overview

Close the T2.5 row: verification checks are selected by the task's
impact (risk band + paths) through the §9.2 ladder instead of running
everything, producing a CT-06 `VerificationPlan`; and the TDD gate gains
the one exception the SPEC allows — no GREEN without RED **or a
recorded, human-approved exception** that lives in the state and the
journal, never as a silent pass.

## Problem

Finalize runs the whole profile (test/lint/typecheck/build) regardless of
a task's blast radius — §9.1/§9.2 demand selection proportional to
impact, and the cross-repo `VerificationPlan` schema (merged in #292) has
no producer. Separately, the TDD machine has no exception path at all:
a task that genuinely cannot fail first (documentation, generated
artifacts) either fakes a red or abandons the loop — the SPEC's answer
is a recorded exception, not a lie.

## Scope

### In Scope

- `verification/impact-selection.ts`: `selectVerification` — a pure
  function mapping (risk band, impact paths, candidate checks) to an
  ordered `VerificationPlan` per the §9.2 ladder, always including
  required checks and preserving the manual-check distinction.
- TDD red exceptions: `recordRedException` writes an approver+reason
  exception onto the task state and journals it; the chain audit accepts
  a green+refactor chain with an exception instead of a qualifying red;
  nothing else weakens.
- Proving tests: `verify.impact.test.ts`, `tdd.red.test.ts`.

### Out of Scope

- ci-agent's plan executor (T1.3c, consumes the plan we produce).
- Rails/React domain selection rules (rails-pack rows, XT-R1).
- The strength gate, review gate, criteria lock — unchanged.
- CLI surface for recording exceptions beyond the engine function
  (hosts call it; a dedicated command can come with the mods wiring).

## Actors

- Planner/engine: selects checks proportional to impact.
- Human approver: records the red exception (approver + reason).
- Finalize: audits the chain — qualifying red or recorded exception.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| CT-06 VerificationPlan schema | reuse | `packages/contracts/src/control-plane/schemas.ts:37-45` |
| Risk bands | reuse | `packages/contracts/src/control-plane/schemas.ts:21-22` |
| TDD session machine | extend | `packages/core/src/tdd/cycle.ts:79-190` |
| Chain audit | extend | `packages/core/src/workflows/feature-workflow.ts:251-270` (`hasCompleteChain`) |
| Journal event pattern | reuse | `packages/core/src/workflows/feature-workflow.ts:136-143` |
| Run-state persistence | reuse | `packages/core/src/workflows/tdd-run-store.ts` |

## Functional Requirements

- FR-001: `selectVerification` orders checks by the §9.2 ladder and
  includes a category exactly when the risk band reaches its rung
  (R0 targeted unit; R1 + lint/typecheck; R2 + integration/regression;
  R3 + full suite/build; R4 + security), with `required` checks always
  included regardless of band.
- FR-002: The selection output is a schema-valid `VerificationPlan`
  whose checks carry their argv, cwd, relevant paths, required flag,
  and a timeout; manual checks stay distinguishable (category preserved
  on the check, never merged into automated PASS).
- FR-003: `recordRedException` requires a non-empty approver and
  reason, appends the exception to the task's state, journals a
  distinct event, and refuses a missing task or run.
- FR-004: The chain audit accepts green+refactor with a recorded
  exception; without one, green-before-red still refuses; the exception
  never satisfies a task that already has a qualifying red (it is
  inert), and finalize reports tasks lacking both.

## Non-Functional Requirements

- NFR-001: Selection is pure — no I/O; the caller supplies candidates.
- NFR-002: Existing TDD tests stay green (no behavior change without an
  exception recorded).
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: `verify.impact.test.ts` proves the ladder: R0 selects the
  targeted unit check only, each band adds its rung, required checks
  survive every band, security appears at R4, the output validates
  against `VerificationPlanSchema`, and manual checks stay distinct.
- ACC-002: `tdd.red.test.ts` proves: green without red refuses (no
  exception); a recorded exception lets green+refactor complete and
  finalize pass; an exception without approver or reason refuses; the
  exception is journaled; a qualifying red makes the exception inert.

## Edge Cases

- An R4 operation still includes every lower rung (ladder is
  cumulative, order by rung).
- A check with no category is treated as required (unknown categories
  fail closed into always-run, not never-run).
- Recording an exception twice appends both (audit history kept), the
  latest one is the recorded exception.
- An exception on an already-completed chain changes nothing.

## Dependencies

- CT-06 schemas (merged #292), risk bands, TDD machine (Phase 1).
- The journal + run-state stores (merged).

## Risks

- RISK-001 (medium): The exception path could weaken the red gate —
  mitigated by approver+reason enforcement, journaling, and the
  inert-when-red rule, all under test.
- RISK-002 (low): Selection categories drift from §9.2 — the test
  pins every rung to its band.

## Open Questions

- Q-001: None — §9.2 fixes the ladder; §7.6 fixes the exception contract.
