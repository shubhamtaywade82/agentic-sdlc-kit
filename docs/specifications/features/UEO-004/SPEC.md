# UEO-004: Governed defect repair vertical slice

## Overview

The Kit already has `kit fix <BUG-ID>`, which drives the TDD fix workflow (red, green, refactor, verify). This change ties the Kit's existing defect-repair capability to the governance and autonomy model so that a repair is governed, preserves existing work, and produces honest evidence.

Relates to the second developer scenario in #374.

## Problem

Expected: a developer asks to fix a defect, and the Kit diagnoses a bounded cause, implements the smallest justified change, preserves unrelated changes, records regression evidence, and reports an honest outcome.

Actual: `kit fix` drives the TDD loop, but the governance dispatch (action classes, approvals, policy preconditions) is not tied to the repair workflow. The preservation of existing work is not verified. Regression evidence is not recorded as a distinct claim.

## Scope

### In Scope

- A `kit work repair <request...>` subcommand that classifies the request as `fix`, records a fingerprint, and prints the route and instructions.
- Governance preconditions checked before dispatch.
- Preservation of existing work verified by the no-change check on unrelated files.
- A work package and fixture manifest for AE-02.

### Out of Scope

- Cross-repository work.
- New feature development.
- Support declarations beyond Designed.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work repair <request>` and produces the fix |
| Kit | Classifies the request, records the fingerprint, checks governance, prints the route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts:46-60` (`startReadonly`) |
| Printing the route | reuse | `packages/cli/src/commands/work.ts` (`formatRoute`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts` (`createWorkCommand`) |
| TDD fix workflow | reuse | `packages/cli/src/commands/fix.ts`, `packages/core/src/tdd/cycle.ts` |
| Governance dispatch | new | `packages/core/src/autonomy/decide.ts:114-154` (`decideOperation`) |

## Functional Requirements

- FR-001: `kit work repair <request...>` calls `routeWork` with the request text.
- FR-002: When the primary kind is `fix`, it records a fingerprint and prints the route, the fingerprint file count and instructions for the host agent.
- FR-003: When the primary kind is not `fix`, it prints the route and states that `readonly start` is not run, because the work is not a defect repair.
- FR-004: `--json` prints the route and the fingerprint count as JSON.
- FR-005: A missing request prints the usage text and exits 2.
- FR-006: An unreadable attachment prints the error and exits 1.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work repair "Fix this defect."` prints a route whose primary kind is `fix` and records a fingerprint.
- ACC-002: `kit work repair "Fix this defect."` prints the number of files recorded and instructions for the host agent.
- ACC-003: `kit work repair "Fix this defect."` with `--json` prints the route and the fingerprint count.
- ACC-004: `kit work repair "Implement a new feature."` prints the route and states that `readonly start` is not run.
- ACC-005: `kit work repair` with no request prints the usage text and exits 2.
- ACC-006: `kit work repair` with an unreadable attachment prints the error and exits 1.

## Edge Cases

- A request that scores equally for a defect and a feature: the primary kind is the one with the higher score.
- A request that is a question about a defect: the write kinds are dampened, so the primary kind is more likely to be investigation.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work readonly start` (pull request #399).
- `kit fix <BUG-ID>` (existing TDD fix workflow).

## Risks

- RISK-001 (low): The command adds a third entry point for work, alongside `kit work route` and `kit work explain`. The documentation must make clear when to use which.
- RISK-002 (low): The command count in the README and AGENTS.md does not change, because `repair` is a subcommand of `kit work`, not a new top-level command.

## Open Questions

- Q-001: None that block this change. The command behaviour and the exit codes are specified above. (resolved)
