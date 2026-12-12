# NEMESIS-006: DAG ownership map — disjoint write ownership (T2.4)

## Overview

Implement the planning half of G-PLAN: a per-task ownership map over the
planned write paths, with conflicts detected exactly where they are
concurrent — two tasks owning the same path with no ordering edge
between them (POL-12). Wire the check into plan validation so an
overlapping plan is refused before any evidence is recorded against it.

## Problem

`planning/dag.ts` rejects cycles and computes execution order, but the
plan carries no notion of who owns which path. G-PLAN requires
"file/component ownership disjoint", and POL-12 denies writes on a
concurrent ownership conflict — without the map, neither can be
enforced, and parallel agents would discover conflicts by colliding.

## Scope

### In Scope

- `planning/ownership.ts`: `computeOwnership` (task → owned paths, from
  the task's `likelyFiles`) and `findOwnershipConflicts` (a shared path
  is a conflict only when neither owner is an ancestor of the other —
  dependent tasks are serialized, not concurrent).
- Plan validation (`planning/validator.ts`) refuses a plan whose
  independent tasks overlap on a path, with the POL-12 message.
- `dag.ownership.test.ts`: cycles rejected, independent overlap
  rejected, dependent overlap allowed, the map is correct, and the
  conflict pairs name the path and both owners.

### Out of Scope

- Worktree isolation and integration-owner reconciliation (T3.3k/T3.3n).
- Runtime write interception (mods route coverage, T1.2m).
- Spec/scaffolding changes.
- Changing how `likelyFiles` is authored.

## Actors

- Planner (agent/human): authors the plan declaring likelyFiles.
- Validator: refuses overlapping independent tasks at G-PLAN.
- Execution: uses the map to keep concurrent writers disjoint.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| DAG cycle detection | reuse | `packages/core/src/planning/dag.ts:71-76` |
| Plan validation pipeline | extend | `packages/core/src/planning/validator.ts:1-50` |
| likelyFiles as the owned-path source | reuse | `packages/contracts/src/planning/task.ts` (`likelyFiles`) |
| Targeting/story-kind finding pattern | reuse | `packages/core/src/planning/targeting.ts`, `story-kind-gates.ts` |
| Error conventions | reuse | `packages/contracts/src/common/errors.ts` |

## Functional Requirements

- FR-001: `computeOwnership` derives, per task, the set of owned
  repo-relative paths from the task's `likelyFiles` (normalized).
- FR-002: `findOwnershipConflicts` reports every path owned by two or
  more tasks where no ownership-holding task is a DAG ancestor of the
  other; tasks connected by a dependency chain are serialized and never
  conflict.
- FR-003: Plan validation fails with a POL-12-cited message when
  conflicts exist; plans without conflicts validate unchanged.
- FR-004: The conflict report names the path and both owners, so the
  planner can either add the missing edge or split the ownership.

## Non-Functional Requirements

- NFR-001: Existing committed plans in this repository still validate
  (their shared paths are dependency-serialized).
- NFR-002: The check is pure and plan-local — no filesystem access.
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: `dag.ownership.test.ts` proves: a cyclic plan is rejected;
  independent tasks sharing a path are rejected; dependent tasks sharing
  a path are accepted; the ownership map matches the plan's likelyFiles;
  conflict reports carry path and owners.
- ACC-002: The validator rejects an overlapping independent plan with a
  POL-12 message, and the existing validator tests stay green.

## Edge Cases

- A path listed by one task only — no conflict, single owner.
- The same path in both directions of a dependency chain (A→B→C all
  owning it) — serialized, no conflict.
- Duplicate path entries within one task's likelyFiles — deduplicated.
- An empty plan / tasks without likelyFiles — empty map, no conflicts.

## Dependencies

- `planning/dag.ts` (merged).
- `planning/validator.ts` pipeline (merged).

## Risks

- RISK-001 (medium): Rejecting plans that previously validated could
  break downstream consumers; the ancestry rule keeps serialized sharing
  legal, and the full suite plus the repo's own plans are the evidence.
- RISK-002 (low): likelyFiles may declare paths a task only reads —
  over-strict disjointness is mitigated by the serialized-sharing rule.

## Open Questions

- Q-001: None — SPEC §7.4 and POL-12 are normative; G-PLAN wording is
  the authority for disjointness.
