# @agentic-sdlc-kit/contracts

Shared types and zod schemas for the Agentic SDLC Kit. Depends on **nothing**.

## Architectural invariant

This package imports nothing from sibling packages. Adding an import from
any other `@agentic-sdlc-kit/*` package is a Critical bug and fails the
`scripts/check-architecture.ts` gate.

See `docs/architecture/ARCHITECTURE.md` §6 and ADR-0007.

## Public surface

- `common/` — `Result<T,E>`, `KitError`, `Errors`, identifier schemas.
- `project/` — `ProjectProfile`, `RepositoryScan`.
- `workflow/` — `WorkflowMode`, `WorkflowStatus`, `WorkflowState`.
- `specification/` — `FeatureSpecification`, `BddScenario`.
- `planning/` — `Task`, `ImplementationPlan`, `DependencyEdge`.
- `verification/` — `Check`, `VerificationReport`, `rollupReportStatus`.
- `policy/` — `PolicyAction`, `PolicyDecision`, `Approval`.

See `docs/contracts/CONTRACTS.md` for the full contract documentation.

## Usage

```ts
import { ProjectProfileSchema, ok, err, Errors } from '@agentic-sdlc-kit/contracts';

const parsed = ProjectProfileSchema.safeParse(input);
if (!parsed.success) {
  return err(Errors.profileInvalid(parsed.error.message));
}
return ok(parsed.data);
```

### Autonomy vocabulary subpath

`@agentic-sdlc-kit/contracts/autonomy` exports the autonomy vocabulary
(`AUTONOMY_OPERATION_KINDS`, `AUTONOMY_VERDICTS`, `STRICTNESS_MODES`,
`POLICY_RULE_IDS`, `NEVER_DOWNGRADABLE`) and the engine's context, decision and
operation types, with no runtime imports. The root re-exports the same values,
and `AutonomyOperationSchema` (root only, zod) validates against them.

### Evidence vocabulary subpath

`@agentic-sdlc-kit/contracts/evidence` exports `EVIDENCE_VERDICTS` and the host
evidence-gate shapes (`EvidenceCheckRecord`, `EvidenceCheckStatus`,
`EvidenceFreshnessInput`, `StrengthVerdict`, `StrengthFreshnessInput`,
`StrengthFreshnessResult`) with no runtime imports. The root re-exports the same
values; the engine lives in `@agentic-sdlc-kit/core/evidence`.

## Build

```bash
pnpm install
pnpm --filter @agentic-sdlc-kit/contracts build
pnpm --filter @agentic-sdlc-kit/contracts test
```
