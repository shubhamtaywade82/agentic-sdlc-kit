# UEO-006: Bounded improvement vertical slice

## Overview

The Kit already has `kit improve scan` (findings), `kit improve issues` (sync) and `kit improve review` (PR review). This change ties the Kit's existing improvement capability to the work intake route so that an assessment-only request produces findings without source modification, and an implementation request discovers callers, tests, conventions and public contracts.

Relates to the third developer scenario in #374.

## Problem

Expected: a developer asks to assess or improve a service, and the Kit produces findings and recommendations (assessment-only) or a bounded refactor with behavior-preservation evidence (implementation), without changing the public API unless reported.

Actual: `kit improve` exists but is not tied to the work intake route. The route does not classify improvement requests as a distinct work kind.

## Scope

### In Scope

- A `kit work improve <request...>` subcommand that classifies the request, and when it is an improvement, records a fingerprint and prints the route and instructions.
- For assessment-only requests, the route already produces findings without source modification.
- For implementation requests, the route discovers callers, tests, conventions and public contracts.

### Out of Scope

- Cross-repository work.
- Support declarations beyond Designed.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work improve <request>` and produces the improvement |
| Kit | Classifies the request, records the fingerprint, prints the route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts` (`startReadonly`) |
| Printing the route | reuse | `packages/cli/src/commands/work.ts` (`formatRoute`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts` (`createWorkCommand`) |
| Improvement scan | reuse | `packages/cli/src/commands/improve.ts` (`scan`) |

## Functional Requirements

- FR-001: `kit work improve <request...>` calls `routeWork` with the request text.
- FR-002: When the primary kind is `refactor`, it records a fingerprint and prints the route, the fingerprint file count and instructions for the host agent.
- FR-003: When the primary kind is not an improvement kind, it prints the route and states that `readonly start` is not run.
- FR-004: `--json` prints the route and the fingerprint count as JSON.
- FR-005: A missing request prints the usage text and exits 2.
- FR-006: An unreadable attachment prints the error and exits 1.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work improve "Refactor this module without changing its public API."` prints a route whose primary kind is `refactor` and records a fingerprint.
- ACC-002: `kit work improve "Refactor this module without changing its public API."` prints the number of files recorded and instructions for the host agent.
- ACC-003: `kit work improve "Refactor this module without changing its public API."` with `--json` prints the route and the fingerprint count.
- ACC-004: `kit work improve "Implement a new feature."` prints the route and states that `readonly start` is not run.
- ACC-005: `kit work improve` with no request prints the usage text and exits 2.
- ACC-006: `kit work improve` with an unreadable attachment prints the error and exits 1.

## Edge Cases

- A request that scores equally for an improvement and a feature: the primary kind is the one with the higher score.
- An assessment-only request: the route produces findings without source modification.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work readonly start` (pull request #399).
- `kit improve scan` (existing command).

## Risks

- RISK-001 (low): The command adds a fourth entry point for work, alongside `kit work route`, `kit work explain` and `kit work repair`. The documentation must make clear when to use which.
- RISK-002 (low): The command count in the README and AGENTS.md does not change, because `improve` is a subcommand of `kit work`, not a new top-level command.

## Open Questions

- Q-001: None that block this change. The command behaviour and the exit codes are specified above. (resolved)
