# UEO-003: Read-only explanation vertical slice

## Overview

`kit work route` already classifies a request and returns a route for read-only kinds such as `explain` and `explore`. `kit work readonly start` and `kit work readonly verify` already record and check the working tree and citations. This change ties them together into one command, `kit work explain`, so that a developer or host agent can run the read-only explanation scenario without naming the internal steps.

Relates to the first developer scenario in #374.

## Problem

Expected: a developer asks for an explanation in plain language and receives the route, a recorded fingerprint and instructions for the host agent, without naming a workflow mode or a provider.

Actual: the three pieces exist but are separate. A developer or host agent must know to run `kit work route`, then `kit work readonly start`, then `kit work readonly verify` in the right order.

## Scope

### In Scope

- A `kit work explain <request...>` subcommand that calls `routeWork`, and, when the primary kind is read-only, records a fingerprint and prints the route and instructions.
- Tests for the new subcommand.
- A paragraph in the README and in `WORK_INTAKE_AND_ROUTING.md`.

### Out of Scope

- Producing the explanation. The host agent or Nexum does that; the Kit checks the result.
- Any change to `routeWork`, the checks or the contract surface.
- Cross-repository work.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work explain <request>` and produces the explanation |
| Kit | Classifies the request, records the fingerprint, prints the route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts:46-60` (`startReadonly`) |
| Printing the route | reuse | `packages/cli/src/commands/work.ts:164-175` (`runReport`) and `packages/core/src/work/brief.ts:17-36` (`formatWorkBrief`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts:177-193` (`createWorkCommand`) |

## Functional Requirements

- FR-001: `kit work explain <request...>` calls `routeWork` with the request text.
- FR-002: When the primary kind is read-only (`explore`, `explain`, `research`, `architecture-review`, `review` or `incident`), it records a fingerprint and prints the route, the fingerprint file count and instructions for the host agent.
- FR-003: When the primary kind is not read-only, it prints the route and states that `readonly start` is not run, because the work is not read-only.
- FR-004: `--json` prints the route and the fingerprint count as JSON.
- FR-005: A missing request prints the usage text and exits 2.
- FR-006: An unreadable attachment prints the error and exits 1.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work explain "Explain how authentication works."` prints a route whose primary kind is `explain` and records a fingerprint.
- ACC-002: `kit work explain "Explain how authentication works."` prints the number of files recorded and instructions for the host agent.
- ACC-003: `kit work explain "Explain how authentication works."` with `--json` prints the route and the fingerprint count.
- ACC-004: `kit work explain "Implement a new feature."` prints the route and states that `readonly start` is not run.
- ACC-005: `kit work explain` with no request prints the usage text and exits 2.
- ACC-006: `kit work explain` with an unreadable attachment prints the error and exits 1.

## Edge Cases

- A request that scores equally for a read-only and a write kind: the primary kind is the one with the higher score; if it is not read-only, `readonly start` is not run.
- A request that is a question ("Why is this slow?"): the write kinds are dampened, so the primary kind is more likely to be read-only.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work readonly start` (pull request #399).

## Risks

- RISK-001 (low): The command adds a second entry point for read-only work, alongside `kit work route` and `kit work readonly start`. The documentation must make clear when to use which.
- RISK-002 (low): The command count in the README and AGENTS.md does not change, because `explain` is a subcommand of `kit work`, not a new top-level command.

## Open Questions

- Q-001: None that block this change. The command behaviour and the exit codes are specified above. (resolved)
