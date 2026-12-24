# Work package: WP-D3-REC-02-CANCELLATION-TIMEOUT

```yaml
workPackageId: 'WP-D3-REC-02-CANCELLATION-TIMEOUT'
roadmapStage: 'D3'
targetGate: 'D3 exit: cancellation and timeout handling'
status: 'implemented'

objective: 'Add pure cancellation and timeout classification helpers that prevent blind retry after an uncertain effect'
nonGoals:
  - 'Crash recovery and checkpoint reconciliation (D3-REC-03)'
  - 'Retry identity and side-effect certainty (D3-REC-04)'
  - 'Execution-provider integration'
  - 'Support declarations beyond Designed'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['3c48742']
  activePullRequests: []
  existingBranch: 'feat/ueo-d3-cancellation-timeout'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/core cancellation.test.ts: 6 passed'
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-REC-02)']
  - document: 'GOVERNANCE_AND_AUTONOMY_MODEL.md'
    sections: ['17.3 Retry', '17.4 Recovery']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/cancellation.ts'
    - 'packages/core/src/work/cancellation.test.ts'
    - 'packages/core/src/work/index.ts'
  providers: []
  allowedActions:
    - 'classify timeouts before or after an effect'
    - 'decide whether an attempt may be cancelled'
    - 'reconcile an interrupted attempt'
    - 'mint a new retry attempt id'
  prohibitedActions:
    - 'merge, push, publish, or release'

implementation:
  contracts: []
  recipes: ['fix (verification: regression-test; governed run: fix)']
  capabilities: []
  compatibilityRequirements: ['helpers are additive and do not change existing execution behavior']
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'Timeout before an effect is classified as before_effect (cancellation.test.ts)'
  negativeScenarios:
    - 'Timeout after an uncertain external effect is not treated as proof of absence (cancellation.test.ts)'
    - 'A completed attempt is not retried blindly (cancellation.test.ts)'
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: ['process execution']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'Helpers are additive; removing them restores prior behavior'
  stateCompatibility: 'No persisted state added'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'Execution providers must call these helpers and report actual repository state.'
```

## Prerequisite

`WP-D3-GOVERNED-DEFECT-REPAIR` records the D3 scope.
