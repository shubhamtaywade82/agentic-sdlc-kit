# NEMESIS-005: Autonomy policy engine — POL-01..12 + strictness (T1.2k)

## Overview

Implement SPEC §12.2's normative decision algorithm in the kit: risk
classification (R0..R4), the twelve deterministic policy rules, the
never-downgradable set (POL-08/09/10), and the three strictness modes
(advisory / enforced / lockdown) with their audit line.

## Problem

The kit judges eight destructive actions (`policy/evaluator.ts`) but has
no risk ladder, no rule ids, no ceiling enforcement, and no strictness
modes. Without the §12.2 engine there is no central authority for
allow/ask/deny that mods and nexum can call — each host would grow its
own verdict logic, exactly the duplication the program forbids (RP-03).

## Scope

### In Scope

- Contracts (`control-plane/autonomy.ts`): strictness modes, POL rule
  ids, decision verdicts (ALLOW/ASK/DENY), operation kinds, the
  `AutonomyOperation` shape, and the decision/context shapes.
- Core (`autonomy/decide.ts`): `classifyOperation` (R0..R4, unknown →
  POL-10), `evaluateRules` (POL-01..08, 11, 12), and `decideOperation`
  implementing the normative pseudocode exactly (POL-10 → POL-09 →
  rules → POL-08 belt → advisory downgrade → lockdown), returning an
  audit line (verdict, risk, rule ids) the caller journals.
- Proving tests `policy.rules.test.ts` (every rule fires with its SPEC
  verdict) and `policy.strictness.test.ts` (modes and never-downgradable).

### Out of Scope

- Route coverage in mods (T1.2m) — the engine is host-agnostic here.
- Secret-pattern scanning itself (POL-03's scanner is the existing
  secret-guard; the engine consumes the boolean fact).
- Fact-finding (allowlist lookups, freshness checks) — hosts supply
  facts; the engine is deterministic over them.
- Replacing the existing `policy/evaluator.ts` (its consumers stay).
- Persistence of the audit trail (the caller journals the audit line).

## Actors

- Host (mods/nexum/CI): supplies operation facts, receives the verdict.
- Engine: classifies, evaluates, downgrades per strictness, audits.
- Human: the ASK path and the approval that POL-11 requires.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Risk bands | reuse | `packages/contracts/src/control-plane/schemas.ts:22` (`RiskBandSchema`) |
| Decision/error conventions | reuse | `packages/contracts/src/common/result.ts`, `errors.ts` |
| Existing policy evaluator | keep (no replacement) | `packages/core/src/policy/evaluator.ts:50-60` |
| Never-downgradable semantics | reuse pattern | `packages/core/src/policy/evaluator.ts:14-18` (verdict is terminal) |
| TDD loop discipline | reuse | NEMESIS-002/003/004 runs (merged) |

## Functional Requirements

- FR-001: `classifyOperation` maps every operation kind to its §12.1
  band; an unknown kind is POL-10, never a guess.
- FR-002: Each rule fires exactly on its SPEC trigger with its SPEC
  verdict: POL-01/02/03/06/07/11/12 DENY, POL-04/05 ASK, POL-08 DENY
  (fail closed), POL-09 DENY above the ceiling, POL-10 DENY on a missing
  result.
- FR-003: `decideOperation` follows the §12.2 pseudocode order; DENY
  beats ASK beats ALLOW; all triggered rule ids are reported.
- FR-004: advisory downgrades a DENY to ASK only when risk ≤ ceiling and
  no never-downgradable rule (POL-08/POL-09/POL-10) fired; every verdict
  is recorded either way. Enforced applies rules as written. Lockdown
  denies every R3+ operation regardless of approvals.
- FR-005: The decision carries an audit line (verdict, risk, rule ids)
  so the caller appends to the audit trail without re-deriving anything.

## Non-Functional Requirements

- NFR-001: The engine is pure — no I/O, no clock, no ambient state.
- NFR-002: Contracts stays dependency-free; core imports contracts only.
- NFR-003: Existing policy tests stay green untouched.

## Acceptance Criteria

- ACC-001: `policy.rules.test.ts` proves every POL-01..12 row: trigger
  fires with its verdict, non-triggers do not, unknown kinds are POL-10,
  and the ceiling yields POL-09.
- ACC-002: `policy.strictness.test.ts` proves advisory downgrade for
  POL-01..07/11/12 at risk ≤ ceiling, never for POL-08/POL-10; enforced
  as written; lockdown denies R3+ even approved; the audit line is
  present on every decision.

## Edge Cases

- A write with no contract-path fact fails closed (missing facts are not
  permission, PR-06).
- POL-08 firing alongside other rules still yields DENY with all ids.
- Lockdown stacks after the ceiling check: an R4 op under ceiling R4 is
  still denied in lockdown.
- An ALLOW decision still records rule ids of advisory ASK rules that
  fired (nothing is silently dropped).

## Dependencies

- `packages/contracts` control-plane module (merged: #292).
- NEMESIS-003's `task-contract/1` for where the ceiling comes from
  (consumed by hosts; the engine takes it as context here).

## Risks

- RISK-001 (low): Rule triggers are facts supplied by hosts — the engine
  documents that missing facts fail closed so a lazy host cannot widen
  policy by omission.
- RISK-002 (low): Name collisions — checked (`AutonomyLevel` exists in
  evolution; the decision types carry distinct names).

## Open Questions

- Q-001: None — §12.2 is normative pseudocode, transcribed exactly.
