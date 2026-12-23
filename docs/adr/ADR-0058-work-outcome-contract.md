# ADR-0058: WorkOutcome contract

Status: proposed (2026-12-23)
Related ADRs: ADR-0024 (local runtime and persistence), ADR-0052 (work intake, work kinds and adaptive gate posture), ADR-0055 (minimum shared contracts), ADR-0057 (universal work orchestration), ADR-ECO-003 (Kit / Mods boundary)

## Context

ADR-0055 deferred `WorkOutcome` until a code consumer exists. Acceptance scenarios AE-01-A12 and AE-04 need a recorded result for non-governed work kinds such as read-only explanations and research. Owner decision D11 fixes the boundary: for governed kinds (`feature`, `fix`) the Kit's `KitCompletionVerdict` governs completion; `WorkOutcome` applies only to non-governed kinds and must never be used to mark a governed run complete.

## Decision

1. **What it is.** `WorkOutcome` is the recorded result of one non-governed work request. Storage is Kit state written by the CLI. KIT-C2 is the only planned writer (`kit work readonly verify`); the path is `<state root>/state/work-outcomes/<requestId>.json`.
2. **Governed refusal.** A route with a governed run (`feature`, `fix`) records no `WorkOutcome`; `KitCompletionVerdict` governs (D11). A route with any kind that is not read-only records none either: its evidence is never checked, so its outcome could not honestly be `completed`.
3. **Status vocabulary.** `completed | partially-completed | failed | abandoned`, a strict subset of the existing `WorkProgress` statuses, in kebab-case as `WorkProgressSchema` already publishes. No underscore spelling. The subset is enforced at compile time.
4. **Completion rule.** Missing or unverifiable evidence is never `completed`; it is `partially-completed` with a limitation recording what could not be verified. A path the Kit could not read (a submodule, a nested repository, a permission error) is unverifiable evidence.
5. **Fields.** Minimal, each with a KIT-C2 consumer: `schemaVersion` (1), `requestId`, `kind`, `status`, `maturity`, `verification`, `evidence[]`, `limitations[]`, `recordedAt`. Explicitly dropped from the design's section 15.2: `revision`, `componentOutcomes`, `claimAssessments`, `blockers`, `continuation` (YAGNI; additive later). The schema is strict and rejects unknown keys.
6. **Trust model.** Same as UEO-001 and `readonly.ts`: Kit state written by the CLI. An agent that can edit Kit state defeats it. The `sdlc-guard` refuses agent writes to Kit state.

## Alternatives considered

- **Reuse `KitCompletionVerdict` for non-governed work.** Rejected: it belongs to governed runs and requires evidence the non-governed kinds do not produce.
- **Include all `WorkProgress` statuses.** Rejected: `proposed`, `ready`, `active` and `waiting` describe in-flight progress, not a recorded outcome.
- **Include the section 15.2 extra fields now.** Rejected: no consumer yet; they can be added additively when a consumer appears.
- **Underscore status spelling.** Rejected: the published `WorkProgress` vocabulary is kebab-case.

## Consequences

- `packages/contracts/src/work/work-outcome.ts` adds `WorkOutcomeSchema`, `WorkOutcomeStatusSchema`, `WORK_OUTCOME_STATUSES` and their types; `packages/contracts/src/work/work-context.ts` extracts `WORK_PROGRESS_STATUSES`.
- A security review of the completion semantics is required before merge, per the canonical README section 6.4.
- KIT-C2 is the first and only planned writer; no CLI or core runtime changes are made here.

## Follow-ups

- KIT-C2 records outcomes under the named state path and enforces the governed-kind refusal.
- Dropped fields are added only with a consumer, as additive schema changes.
- Open questions: none that block this decision.
