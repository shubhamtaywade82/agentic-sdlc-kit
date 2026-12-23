# Work package: WP-D3-WRK-02-BASELINE-FAILURES

```yaml
workPackageId: 'WP-D3-WRK-02-BASELINE-FAILURES'
roadmapStage: 'D3'
targetGate: 'D3 exit, D3-WRK-02 part: baseline and pre-existing-failure records distinguish pre-existing failures from failures introduced by the change'
status: 'verified'

objective: 'Record failing configured checks on the starting tree and classify failed checks in the final verification report as pre-existing, introduced or unknown'
nonGoals:
  - 'Classifying existing developer changes as relevant, unrelated or uncertain (AE-02-A02)'
  - 'Per-test failure identity inside one configured check'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['65aa711', '684c84e']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/core baseline-checks.test.ts: 4 passed'
    - 'packages/cli ae02-defect-repair.test.ts: 5 passed'
    - 'pnpm --filter @agentic-sdlc-kit/core test: 2223 passed, 1 expected fail, 1 skipped'
    - 'pnpm --filter @agentic-sdlc-kit/cli test: 1071 passed, 4 skipped'
    - 'pnpm run check:architecture: OK'
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['8 Roadmap execution model', '9 Required work package']
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-WRK-02)', '9.3 Required scenarios']
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-02']
    sections: ['10.2 AE-02']
  - document: 'UNIVERSAL_WORK_ORCHESTRATION.md'
    sections: ['10.3 Baseline behavior']
  - document: 'ADAPTIVE_WORKFLOW_RECIPES.md'
    sections: ['14.3 Diagnose and repair a defect']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/baseline-checks.ts'
    - 'packages/core/src/work/baseline-checks.test.ts'
    - 'packages/core/src/work/index.ts'
    - 'packages/cli/src/application/work/readonly.ts'
    - 'packages/cli/src/commands/work.ts'
    - 'packages/cli/src/commands/feature/verify.ts'
    - 'packages/cli/src/commands/feature/formats.ts'
    - 'packages/cli/src/application/work/ae02-defect-repair.test.ts'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'deleting unrelated changes'
    - 'resetting, stashing or cleaning developer changes'
    - 'reporting a pre-existing failure as introduced or a new failure as pre-existing'
    - 'merge, release, or deployment'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: ['baselines written before this change stay readable']
  migrationRequirements: []

verification:
  positiveScenarios:
    [
      'AE-02-A05 baseline failures are distinguished from failures introduced by the change: passed (AR-0012)',
      'AE-02-A16 pre-existing failures remain visible in the final report: passed (AR-0012)',
    ]
  negativeScenarios:
    [
      'a failure with no baseline check record stays unknown rather than pre-existing: passed (baseline-checks.test.ts)',
      'a missing profile records a limitation instead of a pass: passed (baseline-checks.test.ts)',
    ]
  degradedScenarios:
    [
      'baseline checks unavailable: recorded limitation, failures stay unknown: passed (baseline-checks.test.ts)',
    ]
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-02-A05: passed (AR-0012)', 'AE-02-A16: passed (AR-0012)']

riskAndGovernance:
  actionClasses:
    ['read (git status)', 'execute configured verification checks (baseline and final)']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'not yet designed'
  stateCompatibility: 'older baselines without the checks record stay readable'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'The baseline stores failed check identities as category id plus exact argv under .ai-kit/state; it is local Kit state and is never sent to a remote service.'
  - 'Classification is per configured check, not per individual test inside one check; per-test failure identity is future work.'
```

## Prerequisite

`WP-D3-WRK-01-EXISTING-WORK-RECORD` records the branch, diffs and untracked paths (`AR-0011`). `kit work readonly start --checks` now runs the profile's configured checks on the starting tree and records which failed; `kit fix <id> verify` reads that record and classifies each failed check in the final report as pre-existing, introduced or unknown. `AR-0012` records `AE-02-A05` and `AE-02-A16` as passed.
