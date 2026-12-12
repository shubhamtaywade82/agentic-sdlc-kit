# NEMESIS-009: Port-based discovery engine (T2.3)

## Overview

Close the T2.3 row: a discovery engine that composes the kit's bounded
repository scan with an injected `RepositoryIntelligencePort` to produce
a schema-valid `TaskImpactReport` (CT-02) — the port supplies the
impact, the scanner supplies the profile, and the whole repository is
never loaded: the engine forwards only the declared relevant paths,
within a hard budget.

## Problem

The kit can scan repositories (git state, stacks, conventions) but has
no discovery stage output: nothing produces the `TaskImpactReport` that
verification planning and risk hints consume, and the
`RepositoryIntelligencePort` (merged in #292) has no caller. Without the
engine, every host would improvise its own discovery — the duplication
the program forbids (RP-05/RP-16 boundary: provenance stays
discovery-grade).

## Scope

### In Scope

- `discovery/discovery-engine.ts`: `runDiscovery` — injects a
  `RepositoryIntelligencePort` (fake in tests; rails-pack/RFE adapter in
  production) and a `RepositoryScanner`; stamps the request's task id
  into the report (anti-contamination); defaults the report's stack from
  the scanner's detected stacks (profile activation); schema-validates
  the merged report (fail closed on a non-conforming port); enforces a
  hard relevant-path budget so a caller cannot dump the whole repository
  into discovery.
- Proving test `discovery.profile.test.ts` with a fake intel port.

### Out of Scope

- The rails-pack adapter and live RFE transport (XT-R2, W2).
- Verification planning from the report (T2.5's selection consumes
  impact separately).
- Baseline health checks (existing runner covers them).
- Persisting discovery results (the host journals what it needs).

## Actors

- Discovery caller (host workflow): supplies the task id and relevant
  paths.
- RepositoryIntelligencePort: supplies impact facts (read-only).
- Engine: composes, validates, enforces the budget.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| RepositoryIntelligencePort + TaskImpactReport | reuse | `packages/contracts/src/control-plane/ports.ts:96-99`, `schemas.ts:78-90` |
| RepositoryScanner (injectable) | reuse | `packages/core/src/discovery/repository-scanner.ts:24-30` |
| Schema validation pattern | reuse | `packages/core/src/intake/task-contract.ts:23-33` |
| Errors/Result conventions | reuse | `packages/contracts/src/common/` |

## Functional Requirements

- FR-001: `runDiscovery` calls the intel port exactly once with the
  request's task id and relevant paths — the engine itself never reads
  target file contents for impact.
- FR-002: The engine stamps the request's task id into the report;
  a port echoing a different task id never leaks through.
- FR-003: When the port's payload omits the stack, the scanner's
  detected stacks become the report's stack (profile activation).
- FR-004: The merged report must validate against
  `TaskImpactReportSchema`; a non-conforming port fails closed with the
  field named.
- FR-005: More relevant paths than the budget (50) is a contract
  error — the caller scopes down; the engine never silently truncates.

## Non-Functional Requirements

- NFR-001: The engine performs no file reads beyond the injected
  scanner's bounded scan.
- NFR-002: Existing discovery tests stay green.
- NFR-003: New/changed files respect repo code standards.

## Acceptance Criteria

- ACC-001: `discovery.profile.test.ts` proves: a schema-valid report is
  produced; the port is called once with the exact request; the
  request's task id is stamped over a port-echoed foreign one; a
  stack-agnostic port yields the scanner's stack; a budget-exceeding
  request is refused; an invalid port payload is refused; a scanner
  failure propagates.

## Edge Cases

- Zero relevant paths: discovery still runs (the port may know the
  repo); the budget is an upper bound, not a minimum.
- A port payload already carrying a stack keeps it (no override).
- A scanner returning no detected stacks with a stack-agnostic port:
  the merged report fails validation honestly (no fabricated stack).

## Dependencies

- CT-02 `TaskImpactReport` + CT-05 `RepositoryIntelligencePort`
  (merged #292); the discovery scanner (merged).

## Risks

- RISK-001 (low): The budget number is policy, not math — 50 paths is
  the starting contract; changing it is a one-line amendment the test
  pins.
- RISK-002 (low): A lying port could still emit plausible-but-wrong
  facts — out of scope: the engine validates shape, the host vouches
  for its port (provenance kinds stay discovery-grade).

## Open Questions

- Q-001: None — §7.2 fixes the output; the port contract is merged.
