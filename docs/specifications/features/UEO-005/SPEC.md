# UEO-005: Governance dispatch for defect repair

## Overview

The Kit's autonomy engine (`decideOperation` in `packages/core/src/autonomy/decide.ts`) classifies operations into risk bands and applies twelve policy rules. The defect-repair workflow (`kit fix`) drives the TDD loop but does not consult the autonomy engine before dispatching a repair. This change ties the governance dispatch to the defect-repair workflow so that policy preconditions are checked before any write.

Relates to the second developer scenario in #374.

## Problem

Expected: before a defect repair is dispatched, the Kit checks that the operation is permitted under the current strictness, that policy preconditions are met, and that the repository state allows the repair.

Actual: `kit fix` drives the TDD loop without consulting the autonomy engine. The governance model exists (`GOVERNANCE_AND_AUTONOMY_MODEL.md`) but is not wired to the repair workflow.

## Scope

### In Scope

- A `kit work repair` enhancement that checks governance preconditions before recording the fingerprint.
- A policy check that verifies the repository is not in a state that would lose unrelated changes.
- A report of the governance decision alongside the route.

### Out of Scope

- Cross-repository work.
- New feature development.
- Support declarations beyond Designed.

## Actors

| Actor | Role |
| --- | --- |
| Developer or host agent | Runs `kit work repair <request>` |
| Kit | Classifies, checks governance, records fingerprint, prints route and instructions |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Request classification and routing | reuse | `packages/core/src/work/route.ts:112-149` (`routeWork`) |
| Recording a working-tree fingerprint | reuse | `packages/cli/src/application/work/readonly.ts:46-60` (`startReadonly`) |
| Autonomy decision engine | reuse | `packages/core/src/autonomy/decide.ts:114-154` (`decideOperation`) |
| Risk band classification | reuse | `packages/core/src/autonomy/decide.ts:22-58` (`classifyOperation`) |
| Subcommand dispatch | extend | `packages/cli/src/commands/work.ts` (`createWorkCommand`) |

## Functional Requirements

- FR-001: `kit work repair` checks governance preconditions before recording the fingerprint.
- FR-002: The governance check verifies that the repository state allows the repair (not dirty with unrelated changes that would be lost).
- FR-003: The report includes the governance decision (allowed or denied, with reason).
- FR-004: If governance denies the repair, the command exits 1 and does not record a fingerprint.
- FR-005: `--json` includes the governance decision in the output.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.

## Acceptance Criteria

- ACC-001: `kit work repair "Fix this defect."` checks governance before recording the fingerprint.
- ACC-002: The report includes the governance decision.
- ACC-003: `kit work repair "Fix this defect."` with `--json` includes the governance decision.
- ACC-004: When governance denies the repair, the command exits 1 and does not record a fingerprint.

## Edge Cases

- A repository with uncommitted changes: governance checks whether they would be lost.
- A request that is not a defect repair: governance is not checked.

## Dependencies

- `kit work route` (ADR-0052).
- `kit work repair` (pull request #424).
- `decideOperation` from `packages/core/src/autonomy/decide.ts`.

## Risks

- RISK-001 (low): The governance check adds a step to the repair flow. The documentation must make clear when it applies.
- RISK-002 (low): The command count in the README and AGENTS.md does not change, because `repair` is a subcommand of `kit work`, not a new top-level command.

## Open Questions

- Q-001: None that block this change. The command behaviour and the exit codes are specified above. (resolved)
