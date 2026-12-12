# NEMESIS-003: TaskContract validation (T2.1)

## Overview

Implement SPEC §7.1.1: the `task-contract/1` contract with validation and
append-only, human-approved amendments, and wire it into G-INTAKE so the
intake stage structurally requires a schema-valid contract.

## Problem

G-INTAKE (SPEC §6.4) says "TaskContract exists and validates against
`nemesis://schema/task-contract/1`; objective + testable acceptance criteria
present" — but no such schema, validation, or intake-stage requirement exists
in the kit. Without it, intake is a stage you can enter with nothing, and
acceptance criteria can change silently after the fact.

## Scope

### In Scope

- `task-contract/1` zod schema in contracts: id `^NEM-`, type enum,
  title/objective, acceptance criteria (min 1), constraints, non-goals,
  autonomy flags, `autonomy_ceiling` R0–R4, relevant paths, amendments.
- Core validation (`validateTaskContract`) and the amendment reducer
  (`amendTaskContract`): append-only, human-approved, criteria-immutable.
- G-INTAKE wiring: the intake stage context must carry a schema-valid
  TaskContract; application transition tests updated to prove it.

### Out of Scope

- T2.2's full 13-state `ST-*` table (separate row).
- T1.2k's policy engine (separate row).
- Persistence of task contracts (intake context carries them; storage is
  the checkpoint store's job).
- Cross-repo consumers (mods/nexum) of the contract.

## Actors

- Intake caller (agent/operator): supplies the TaskContract.
- Workflow engine: validates the contract at the intake stage.
- Human: approves amendments (recorded, never silent).

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Zod schema conventions | reuse | `packages/contracts/src/control-plane/schemas.ts:15-40` |
| Stage context validation | extend | `packages/core/src/workflows/application/validators.ts:12-88` |
| Application context shape | extend | `packages/contracts/src/application/application-state.ts` (`ApplicationContext`) |
| Fail-closed blocked transitions | reuse | `packages/core/src/workflows/application/transitions.ts:172-186` |
| Result/error conventions | reuse | `packages/contracts/src/common/result.ts`, `errors.ts` |

## Functional Requirements

- FR-001: The schema rejects a bad id (`^NEM-` pattern), an empty
  acceptance-criteria array, unknown autonomy values, and an unknown
  ceiling; it accepts the SPEC §7.1.1 example shape.
- FR-002: `validateTaskContract` returns the parsed contract or a
  contract-invalid error naming the field.
- FR-003: `amendTaskContract` appends an amendment (approved_by, reason,
  recorded_at) and never mutates existing fields; an amendment that
  changes acceptance criteria is refused; the input contract is untouched
  (pure function).
- FR-004: The intake stage requirement refuses a context without a
  schema-valid `taskContract`, producing the standard blocked outcome
  (no stage movement).

## Non-Functional Requirements

- NFR-001: contracts stays dependency-free (zod only).
- NFR-002: All existing application-transition tests stay green after the
  intake requirement lands.
- NFR-003: New files respect repo code standards.

## Acceptance Criteria

- ACC-001: `contract.schema.test.ts` proves the §7.1.1 schema accepts a
  valid contract and rejects invalid id/criteria/autonomy/ceiling.
- ACC-002: `contract.amendment.test.ts` proves amendments are append-only,
  human-approved, criteria-immutable, and leave the source untouched.
- ACC-003: The application gate tests prove intake blocks without a valid
  TaskContract and advances with one.

## Edge Cases

- An amendment with an empty `reason` is invalid (schema requires the
  fields; the reducer additionally refuses empty strings).
- A contract with `non_goals`/`constraints`/`relevant_paths` omitted
  still validates (optional arrays default to empty).
- The intake requirement applies to `start` and to `resume` at intake —
  both must see the contract.

## Dependencies

- `packages/contracts` control-plane module (NEMESIS-002).
- `packages/core` application workflow (Phase 1 fail-closed gates).

## Risks

- RISK-001 (medium): Adding an intake requirement changes transition test
  fixtures; the kit loop records each red/green honestly.
- RISK-002 (low): Schema naming collisions — checked against existing
  contracts exports (`TaskContract` is unused).

## Open Questions

- Q-001: None — the §7.1.1 schema is normative verbatim.
