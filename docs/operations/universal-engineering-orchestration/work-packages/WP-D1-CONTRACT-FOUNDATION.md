# Work package: WP-D1-CONTRACT-FOUNDATION

```yaml
workPackageId: "WP-D1-CONTRACT-FOUNDATION"
roadmapStage: "D1"
targetGate: "D1 exit: contract fixtures, projection concurrency, idempotency, safe unknown handling, repository snapshots, and completion invariants"
status: "proposed"

objective: "Establish the minimum shared contracts and authority boundaries required by the read-only explanation scenario AE-01, without publishing the full conceptual contract model"
nonGoals:
  - "The complete contract model described in UNIVERSAL_WORK_CONTRACTS.md"
  - "Cross-repository execution"
  - "Any support declaration"

currentState:
  repositories: ["agentic-sdlc-kit"]
  commitShas: ["e5954f3", "fbf40f5"]
  activePullRequests: ["#379", "#378", "#377"]
  existingBranch: "docs/universal-engineering-orchestration"
  existingWorktreeChanges: "none on this branch when the contract code was committed"
  baselineChecks:
    - "pnpm --filter @agentic-sdlc-kit/contracts typecheck: passed"
    - "pnpm --filter @agentic-sdlc-kit/contracts test: 44 files, 496 tests passed"
  preExistingFailures: []

documentsConsulted:
  - document: "README.md"
    sections: ["6.4 Keep contracts minimal", "8 Roadmap execution model", "9 Required work package"]
  - document: "UNIVERSAL_WORK_CONTRACTS.md"
    sections: []

scope:
  repositories: ["agentic-sdlc-kit"]
  paths:
    - "packages/contracts/src/universal-engineering-orchestration/"
    - "fixtures/universal-engineering-orchestration/contracts/"
  providers: []
  allowedActions:
    - "add contract schemas and tests inside packages/contracts"
    - "add fixture manifests"
  prohibitedActions:
    - "changes outside packages/contracts for this package"
    - "merge, push, publish, or release"
    - "destructive Git operations"

implementation:
  contracts:
    - "WorkIdSchema"
    - "WorkRequestSchema"
    - "WorkProjectionSchema"
    - "EvidenceRecordSchema"
    - "OutcomeStatusSchema"
    - "UeoRepositorySnapshotSchema"
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios:
    - "schema validity unit tests: run, passed"
    - "pnpm run verify on this branch's working tree, 2026-12-20: exit 0. It covered the contract code at commits e5954f3 and fbf40f5 plus the formatting-only change to the test file."
  negativeScenarios:
    - "invalid WorkId and empty repository list rejected: unit-tested, passed"
    - "unknown field on WorkRequest tolerated: unit-tested, passed"
  degradedScenarios:
    - "unknown schema version: not implemented, not tested"
  recoveryScenarios:
    - "projection concurrency and single-writer behavior: not implemented, not tested"
  rollbackScenarios:
    - "removal of the module and its export: not exercised"
  acceptanceAssertions:
    - "AC-CON: not run"

riskAndGovernance:
  actionClasses: ["source edit in packages/contracts", "documentation edit"]
  networkAccess: "none-unless-explicitly-required"
  credentialAccess: "none-unless-explicitly-authorized"
  approvalsRequired:
    - "merge or push of this branch"
    - "any change to the public surface of @agentic-sdlc-kit/contracts"

rollback:
  disablementBehavior: "remove the export line from packages/contracts/src/index.ts and delete the module directory"
  stateCompatibility: "no stored state and no other package uses these schemas yet"

supportImpact:
  declarationBefore: "not_advertised"
  declarationAfter: "unchanged-until-evidence-is-reviewed"

openQuestions:
  - "The schemas have not been compared with UNIVERSAL_WORK_CONTRACTS.md and may need to be reconciled or replaced."
  - "The schemas are exported from the package root index.ts, which widens the public surface of @agentic-sdlc-kit/contracts; this has not been reviewed."
  - "Whether open pull requests #379, #378, and #377 affect this package has not been determined."
  - "The repository snapshot schema is named UeoRepositorySnapshot because a RepositorySnapshot contract already exists in the dashboard contracts; the relationship between the two has not been reviewed."
```

## What exists

- `packages/contracts/src/universal-engineering-orchestration/contracts.ts` and its test file.
- Two fixture manifests under `fixtures/universal-engineering-orchestration/contracts/`; no code loads them yet.

## What has not been done

Every item listed above as not run, not tested, or not exercised. The unit tests show that the schemas accept and reject the chosen examples. They do not show that the schemas match the canonical contract document.
