# ELICIT-001: Agent-derived, evidence-gated clarification

## Overview
Replace the static question bank with questions the agent derives from the actual task. Ask a human only where genuine ambiguity or an unsafe assumption exists; ask nothing when the ticket is clear.

## Problem
1. The clarification gate uses a hardcoded bank of 13 questions, many of which are irrelevant to the specific feature (e.g., asking about database schema changes for a frontend-only feature).
2. Agents fill in drafts for blocking questions but still show all bank questions as forms, creating unnecessary friction.
3. There's no mechanism for an agent to attest "no open ambiguity" and proceed without human interaction.

## Reuse Decisions
| Capability | Decision | Evidence |
|---|---|---|
| Elicitation engine (recordAnswer, gateStatus) | extend | `packages/core/src/elicitation/engine.ts` |
| Clarification gate (clarificationStatus) | extend | `packages/core/src/elicitation/clarification.ts` |
| Question bank | demote to legacy | `packages/core/src/elicitation/question-bank.ts` |
| CLI elicit command | extend | `packages/cli/src/commands/elicit.ts` |
| MCP kit_elicit tool | extend | `packages/cli/src/commands/mcp.ts` |
| Next action protocol | extend | `packages/contracts/src/workflow/next-action.ts` |
| Journal events | extend | `packages/contracts/src/observer/journal.ts` |

## Scope

### In Scope
- Contracts v2: `ClarificationQuestion`, `ElicitationRecordV2`, Zod schemas, strict unknown-key refusal
- Engine: record-scoped validation, `validateProposal` with evidence refs
- Coverage module: evidence-triggered risk area detection (schema, auth, production, data-sensitivity)
- Clarification state machine: v1/v2 dispatch, AWAITING_PROPOSAL state, attestation
- CLI: `--questions` flag for proposal import, phase-aware `--check`
- MCP: proposal mode in `kit_elicit`
- Host instructions: propose-first flow
- ADR-0064, docs, migration converter (v1→v2)

### Out of Scope
- TDD phase changes
- Criteria lock changes
- Verdict changes
- Runtime guard changes
- Exemption semantics changes

## Acceptance Criteria
- AC-1: No record → proposal action with zero forms
- AC-2: Only proposed blocking questions asked
- AC-3: Attestation opens gate
- AC-4: Invalid evidence refused
- AC-5: Coverage gap refused with named area
- AC-6: Agent blocking-answer exit 3
- AC-7: v1 + exemption regression
- AC-8: Malformed v2 fails closed
- AC-9: No bank question ever injected for new features
- AC-10: Three entry points agree

## Acceptance Criteria Details
- **AC-1**: A new feature with no ELICITATION.json → `kit next` returns `requiredAction: 'agent.clarification-proposal'`, no human forms shown
- **AC-2**: Only proposed blocking questions are asked as forms; non-blocking questions are recorded as assumptions
- **AC-3**: An attestation (questions: [] + non-empty basis) opens the gate without human interaction
- **AC-4**: A question with no valid evidence refs is refused (not saved)
- **AC-5**: If plan evidence touches migrations/auth/external calls, a corresponding question must be present or refusal names the uncovered area
- **AC-6**: An agent attempting to answer a blocking question directly gets exit code 3 (human-only)
- **AC-7**: v1 records (bank-era) continue to govern exactly as before; exemptions work unchanged
- **AC-8**: A malformed or foreign v2 record is refused (fail-closed)
- **AC-9**: No question from the static bank is ever injected for a new feature using v2
- **AC-10**: `feature start`, `kit next`, and `kit elicit --check` all agree on the gate state
