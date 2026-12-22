# UEO-008: Bounded feature vertical slice

## Overview

The Kit already has `kit work route` which classifies feature requests as `feature`. This change ties the Kit's existing feature capability to the work intake route so that a feature request records a fingerprint and prints the route and instructions.

Relates to the fifth developer scenario in #374 (AE-05).

## Problem

Expected: a developer asks to implement a feature, and the Kit produces a route with red-green-refactor verification and records a fingerprint for the no-change check.

Actual: `kit work route` classifies feature requests but there is no dedicated subcommand that records a fingerprint and prints instructions.

## Scope

### In Scope

- A `kit work feature <request...>` subcommand that classifies the request, and when it is a feature, records a fingerprint and prints the route and instructions.
- For non-feature requests, it prints the route and states that `readonly start` is not run.

### Out of Scope

- Cross-repository work.
- Support declarations beyond Designed.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work feature <request>` and produces the feature |
| Kit | Classifies the request, records the fingerprint, prints the route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts` (`startReadonly`) |
| Printing the route | reuse | `packages/cli/src/commands/work.ts` (`formatRoute`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts` (`createWorkCommand`) |

## Functional Requirements

- FR-001: `kit work feature <request...>` calls `routeWork` with the request text.
- FR-002: When the primary kind is `feature`, it records a fingerprint and prints the route, the fingerprint file count and instructions for the host agent.
- FR-003: When the primary kind is not a feature kind, it prints the route and states that `readonly start` is not run.
- FR-004: `--json` prints the route and the fingerprint count as JSON.
- FR-005: A missing request prints the usage text and exits 2.
- FR-006: An unreadable attachment prints the error and exits 1.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work feature "Implement this feature using the repository’s existing conventions."` prints a route whose primary kind is `feature` and records a fingerprint.
- ACC-002: `kit work feature "Implement this feature using the repository’s existing conventions."` prints the number of files recorded and instructions for the host agent.
- ACC-003: `kit work feature "Implement this feature using the repository’s existing conventions."` with `--json` prints the route and the fingerprint count.
- ACC-004: `kit work feature "Refactor this module without changing its public API."` prints the route and states that `readonly start` is not run.
- ACC-005: `kit work feature` with no request prints the usage text and exits 2.
- ACC-006: `kit work feature` with an unreadable attachment prints the error and exits 1.

## Edge Cases

- A request that scores equally for feature and refactor: the primary kind is the one with the higher score.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work readonly start` (pull request #399).

## Risks

- RISK-001 (low): The command adds a sixth entry point for work. The documentation must make clear when to use which.

## Open Questions

- Q-001: None that block this change. (resolved)
