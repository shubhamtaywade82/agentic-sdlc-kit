# Work package: WP-D1-CONTRACT-FOUNDATION

```yaml
workPackageId: 'WP-D1-CONTRACT-FOUNDATION'
roadmapStage: 'D1'
targetGate: 'D1 exit: contract fixtures, projection concurrency, idempotency, safe unknown handling, repository snapshots, and completion invariants'
status: 'proposed'

objective: 'Establish the minimum shared contracts and authority boundaries required by the read-only explanation scenario AE-01, without publishing the full conceptual contract model'
nonGoals:
  - 'The complete contract model described in UNIVERSAL_WORK_CONTRACTS.md'
  - 'Cross-repository execution'
  - 'Any support declaration'
  - 'Adding contract types to the public surface without a design record'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['e5954f3', 'fbf40f5', 'c7d87a3']
  activePullRequests: ['#393']
  existingBranch: 'docs/universal-engineering-orchestration'
  existingWorktreeChanges: 'none on this branch when the contract code was committed'
  baselineChecks:
    - 'pnpm --filter @agentic-sdlc-kit/contracts typecheck: passed'
    - 'pnpm --filter @agentic-sdlc-kit/contracts test: 44 files, 496 tests passed'
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['6.4 Keep contracts minimal', '8 Roadmap execution model', '9 Required work package']
  - document: 'UNIVERSAL_WORK_CONTRACTS.md'
    sections: []
  - document: 'ADR-0055-ueo-minimum-shared-contracts.md'
    sections: ['Decision', 'Consequences', 'Follow-ups']

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions:
    - 'propose contract schemas in a design record'
  prohibitedActions:
    - 'adding contract types to the public surface without a design record and a separate pull request'
    - 'merge, push, publish, or release'
    - 'destructive Git operations'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'schema validity unit tests: run and passed before the schemas were removed from the branch'
    - 'pnpm run verify on the branch working tree, 2026-12-20: exit 0, before the schemas were removed'
  negativeScenarios:
    - 'invalid WorkId and empty repository list rejected: unit-tested and passed before removal'
    - 'unknown field on WorkRequest tolerated: unit-tested and passed before removal'
  degradedScenarios:
    - 'unknown schema version: not implemented, not tested'
  recoveryScenarios:
    - 'projection concurrency and single-writer behavior: not implemented, not tested'
  rollbackScenarios:
    - 'not applicable: nothing from this package is in the branch'
  acceptanceAssertions:
    - 'AC-CON: not run'

riskAndGovernance:
  actionClasses: ['documentation edit']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired:
    - 'a design record (ADR) before any contract type is added'
    - 'a separate pull request for any contract change'
    - 'merge or push of any branch'

rollback:
  disablementBehavior: 'not applicable: nothing from this package is in the branch'
  stateCompatibility: 'no stored state uses anything from this package'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'ADR-0055 records the decision: no new contract schema is added in D1. The three new contracts that Q5 names (CapabilityDescriptor, WorkProgress, WorkOutcome) come in a pull request of their own after D1.'
  - 'Shared work identity is an open register item (KIT-023, proposed). The WorkId schema must be compared with it when that item is settled.'
  - 'Each schema must be reconciled with ADR-0052, replaced by it, or dropped.'
  - 'The design record that CONTRIBUTING.md requires for a contract change has not been written.'
  - 'The repository snapshot schema was named UeoRepositorySnapshot because a RepositorySnapshot contract already exists in the dashboard contracts. The relationship between the two was not reviewed.'
```

## Status note

**Proposed only. No code from this package is in the branch.** The D1 exit evidence does not exist.

## What existed, and where it went

Six proposed schemas with unit tests were added to this branch: `WorkId`, `WorkRequest`, `WorkProjection`, `EvidenceRecord`, `OutcomeStatus` and `UeoRepositorySnapshot`. They are in the branch history at commits `e5954f3`, `fbf40f5` and `c7d87a3`.

A later commit on this branch, `revert: remove the proposed UEO contract schemas from this branch`, removes them again. They are not part of pull request #393.

## Why they were removed

1. `CONTRIBUTING.md` requires a design record (ADR) for a contract change and asks for contract changes to arrive in their own pull request. The schemas had neither.
2. The Phase 0 roadmap on `main` describes the design phase as documentation only.
3. `kit work route` and its work contracts (ADR-0052) landed on `main` the same day. The schemas were written without knowledge of them and were never compared with them.

The unit tests showed only that the schemas accepted and rejected the chosen examples. No scenario ever used them.

## How they could return

In a pull request of their own, with an ADR, after each schema has been compared with the `work` contracts of ADR-0052 and with KIT-023, and with tests written first. ADR-0055 is the design record for this decision.
