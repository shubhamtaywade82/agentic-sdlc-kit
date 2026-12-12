# NEMESIS-008: Reviewer independence + release readiness verdicts (T2.6)

## Overview

Close the T2.6 row: the review contract gains its independence rule (a
significant change may not be reviewed by the same lineage that
implemented it, fail-closed when identity is undeclared), and release
readiness becomes a deterministic truth table (GO / CONDITIONAL_GO /
NO_GO) over checks, approvals, and explicitly permitted non-blocking
conditions.

## Problem

`startReviewRun` records who ran the review nowhere, so §10.1's rule —
"for significant changes use a different reviewer agent/model from the
implementer" — cannot be enforced anywhere. And the release stage has a
gate result (G-RELEASE PASS) but no verdict engine: §10.3's GO /
CONDITIONAL_GO / NO_GO conditions exist only as prose, so readiness
decisions would be ad-hoc per host.

## Scope

### In Scope

- `review/independence.ts`: `requireIndependentReviewer` — pure gate;
  significant changes require declared implementer and reviewer
  identities that differ in agent id or model; undeclared identity on a
  significant change fails closed.
- Wiring: `startReviewRun` accepts optional `significance`,
  `implementer`, `reviewer`; declaring `significant` turns the gate on.
- `readiness/verdict.ts`: `releaseReadinessVerdict` — the §10.3 truth
  table: mandatory checks pass and approvals recorded; the only
  remaining conditions are explicitly permitted, documented, and
  non-blocking; manual checks are recorded distinctly and never merged
  into automated PASS (they are open conditions, not passes).
- Contracts: the `GO | CONDITIONAL_GO | NO_GO` verdict enum.
- Proving tests: `review.independence.test.ts`, `release.verdict.test.ts`.

### Out of Scope

- Mods/nexum host wiring (W3/W4 rows declare identity everywhere).
- The release-conductor mod and publish/deploy authorization (separate
  decisions per §10.3's closing paragraph).
- Review finding severities/dispositions (already governed by the
  review workflow and P0–P3).
- CI status ingestion into readiness inputs (hosts supply facts).

## Actors

- Reviewer (agent/model): reviews; identity declared for significant
  changes.
- Implementer: the agent/model that produced the change.
- Release owner: supplies the checklist facts and the permitted list.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Review run start | extend (optional identity fields) | `packages/core/src/workflows/review/review-workflow.ts:33-43,116-118` |
| Fail-closed Result pattern | reuse | `packages/contracts/src/common/result.ts`, `errors.ts` |
| Verdict enum placement | extend control-plane | `packages/contracts/src/control-plane/schemas.ts` |
| P0–P3 severities | reuse (unchanged) | `packages/contracts/src/review/findings.ts` |
| TDD loop discipline | reuse | NEMESIS-005/006/007 runs (merged) |

## Functional Requirements

- FR-001: A `significant` change with a same-lineage reviewer (same
  agent id AND same model) is refused.
- FR-002: A `significant` change with either identity undeclared is
  refused — independence that cannot be proven does not pass.
- FR-003: A `minor` change never requires identity; differing agent or
  model satisfies the rule.
- FR-004: `startReviewRun` enforces the gate exactly when the caller
  declares `significance: 'significant'`; undeclared callers keep the
  current behavior (hosts opt in per §10.1).
- FR-005: `releaseReadinessVerdict` yields NO_GO when any mandatory
  check fails or is missing, any required approval is unrecorded, or any
  open condition is not explicitly permitted; CONDITIONAL_GO when all
  mandatory checks pass, approvals are recorded, and the only remaining
  conditions are permitted and documented; GO when nothing remains.
- FR-006: A mandatory manual check is an open condition (permitted ⇒
  CONDITIONAL_GO, never a PASS); a failing optional check is likewise an
  open condition.

## Non-Functional Requirements

- NFR-001: Both engines are pure functions over supplied facts.
- NFR-002: Existing review-workflow and CLI review tests stay green.
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: `review.independence.test.ts` proves: same-lineage refused
  for significant; differing agent or model accepted; undeclared refused
  for significant; minor unaffected; and the wired `startReviewRun`
  refuses a same-lineage significant review while undeclared callers
  start as before.
- ACC-002: `release.verdict.test.ts` proves the full §10.3 truth table:
  GO, CONDITIONAL_GO (permitted open conditions, manual checks,
  permitted failing optional checks), NO_GO (mandatory fail/missing,
  unrecorded approval, unpermitted open condition), and that no failing
  input ever yields GO.

## Edge Cases

- Both identities declared with empty strings: treated as undeclared.
- `permittedConditions` listing a condition that is not open is inert.
- An approval list with zero entries and no required approvals: fine —
  approvals are facts, not defaults.
- A manual check that is optional and not open-listed: inert (manual
  optional checks are not blocking).

## Dependencies

- Review workflow (merged), control-plane contracts (merged #292).
- Journal (unchanged — the review events already exist).

## Risks

- RISK-001 (low): Opt-in enforcement could let hosts skip the rule —
  mitigated by fail-closed-on-declared-significance and by W3 wiring
  that declares identity for every review.
- RISK-002 (low): The truth table could drift from §10.3 — the test
  pins every row to the spec's conditions.

## Open Questions

- Q-001: None — §10.1 and §10.3 are normative.
