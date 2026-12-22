# UEO-009: Bounded PR review vertical slice

## Overview

The Kit already has `kit work route` which classifies review requests as `review`. This change ties the Kit's existing review capability to the work intake route so that a PR review request records a fingerprint and prints the route and instructions.

Relates to the sixth developer scenario in #374 (AE-06).

## Problem

Expected: a developer asks to review a pull request, and the Kit produces a route with revision-bound findings and records a fingerprint for the no-change check.

Actual: `kit work route` classifies review requests but there is no dedicated subcommand that records a fingerprint and prints instructions.

## Scope

### In Scope

- A `kit work review <request...>` subcommand that classifies the request, and when it is a review, records a fingerprint and prints the route and instructions.
- For non-review requests, it prints the route and states that `readonly start` is not run.

### Out of Scope

- Cross-repository work.
- Support declarations beyond Designed.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work review <request>` and produces the review |
| Kit | Classifies the request, records the fingerprint, prints the route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts` (`startReadonly`) |
| Printing the route | reuse | `packages/cli/src/commands/work.ts` (`formatRoute`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts` (`createWorkCommand`) |

## Functional Requirements

- FR-001: `kit work review <request...>` calls `routeWork` with the request text.
- FR-002: When the primary kind is `review`, it records a fingerprint and prints the route, the fingerprint file count and instructions for the host agent.
- FR-003: When the primary kind is not a review kind, it prints the route and states that `readonly start` is not run.
- FR-004: `--json` prints the route and the fingerprint count as JSON.
- FR-005: A missing request prints the usage text and exits 2.
- FR-006: An unreadable attachment prints the error and exits 1.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work review "Review this pull request."` prints a route whose primary kind is `review` and records a fingerprint.
- ACC-002: `kit work review "Review this pull request."` prints the number of files recorded and instructions for the host agent.
- ACC-003: `kit work review "Review this pull request."` with `--json` prints the route and the fingerprint count.
- ACC-004: `kit work review "Implement a new feature."` prints the route and states that `readonly start` is not run.
- ACC-005: `kit work review` with no request prints the usage text and exits 2.
- ACC-006: `kit work review` with an unreadable attachment prints the error and exits 1.

## Edge Cases

- A request that scores equally for review and investigate: the primary kind is the one with the higher score.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work readonly start` (pull request #399).

## Risks

- RISK-001 (low): The command adds a seventh entry point for work. The documentation must make clear when to use which.

## Open Questions

- Q-001: None that block this change. (resolved)
