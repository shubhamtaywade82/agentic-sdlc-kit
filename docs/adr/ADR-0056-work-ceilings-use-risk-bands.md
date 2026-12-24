# ADR-0056: Work ceilings use the Kit's risk bands

Status: proposed (2026-12-22)
Related ADRs: ADR-0052 (work intake, work kinds and adaptive gate posture), ADR-0055 (minimum shared contracts for the Universal Engineering Orchestration design)

## Context

PR #421 added a second ceiling vocabulary beside the Kit's risk bands: `AUTONOMY_CEILINGS` (`A0` to `A4`), `AutonomyCeilingSchema`, `AUTONOMY_CEILING_TO_RISK_BAND` and `autonomyCeilingToRiskBand`. `WorkRequest.constraints.autonomyCeiling` and `WorkIntent.autonomyCeiling` defaulted to `A2`, and `decideOperation` took the lower of the task contract's ceiling and the mapped A-level.

The owner decided on 2026-12-21 (Q1 in `docs/architecture/universal-engineering-orchestration/CODE_BASELINE.md` section 6) to drop A0 to A4 and use the Kit's R0 to R4 bands with `ALLOW`, `ASK` and `DENY` verdicts. The R3 ceiling is unchanged, so R4 classifies operations and is never a ceiling. The map added in #421 is an identity (A0 to R0 through A4 to R4), which does not match Q1's reading of older text: A0 and A1 to R0, A2 to R1, A3 to R2, A4 to R3 or R4 per operation.

No release contains the A-level names: 2.13.0 has none, and #421 is unreleased. No caller passes an A-level ceiling to the policy engine.

## Decision

1. Remove `AUTONOMY_CEILINGS`, `AutonomyCeiling`, `AutonomyCeilingSchema`, `AUTONOMY_CEILING_TO_RISK_BAND` and `autonomyCeilingToRiskBand`. `packages/core/src/autonomy/decide.ts` and the autonomy vocabulary return to their 2.13.0 text, so the task contract's ceiling is the only ceiling the policy engine reads.
2. `WorkRequest.constraints.autonomyCeiling` is an optional band from `R0` to `R3`, with no default, as `UNIVERSAL_WORK_CONTRACTS.md` section 5 describes. It can only lower the work's ceiling: `WorkIntent.riskCeiling` is the lower of the route's ceiling and this cap. It never grants authority.
3. `WorkIntent` has no `autonomyCeiling`. `riskCeiling` carries the ceiling.
4. `ApprovalRequirement.autonomyCeiling` is a `RiskBand`, not free text.

## Alternatives considered

- **Keep A0 to A4 and correct the map to Q1's reading.** Rejected: Q1 drops A0 to A4, and two ceiling vocabularies need two sets of tests and documentation for one rule.
- **Remove the request's cap.** Rejected: the contract design keeps an optional R0 to R3 cap on the request, and a cap that can only lower the ceiling cannot widen authority.
- **Narrow `AutonomyContext.ceiling` and the task contract's `autonomy_ceiling` to R0 to R3.** Deferred: both shipped in 2.13.0 with R0 to R4, and tests use R4 as "no cap". Narrowing them changes released behaviour and is the owner's decision.

## Consequences

- `kit work orchestrate --json` no longer prints `intent.autonomyCeiling`.
- A request without a cap gets the same `riskCeiling` as before.
- A task contract may still declare R4 as its ceiling; R3 stays a convention there until the deferred alternative is decided.
