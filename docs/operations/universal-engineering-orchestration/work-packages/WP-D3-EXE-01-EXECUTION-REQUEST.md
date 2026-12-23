# Work package: WP-D3-EXE-01-EXECUTION-REQUEST

```yaml
workPackageId: 'WP-D3-EXE-01-EXECUTION-REQUEST'
roadmapStage: 'D3'
targetGate: 'D3 exit: execution request correlation and digests'
status: 'implemented'

objective: 'Add pure bounded execution request correlation and request-digest helpers'
nonGoals:
  - 'Execution-provider adaptation (D3-EXE-02)'
  - 'Support declarations beyond Designed'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['534ac729cec4ba1303669fe7986fdf13238ac4ba']
  activePullRequests: []
  existingBranch: 'feat/ueo-d3-execution-request'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/core execution-request.test.ts: 4 passed'
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-EXE-01)']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/execution-request.ts'
    - 'packages/core/src/work/execution-request.test.ts'
    - 'packages/core/src/work/index.ts'
  providers: []
  allowedActions:
    - 'build a request digest'
    - 'correlate a result to its request'
    - 'detect stale repository scope'
  prohibitedActions:
    - 'merge, push, publish, or release'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: ['helpers are additive']
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'Result matches request (execution-request.test.ts)'
  negativeScenarios:
    - 'Stale digest is rejected (execution-request.test.ts)'
    - 'Stale repository scope is detected (execution-request.test.ts)'
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: ['execution']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'Helpers are additive'
  stateCompatibility: 'No persisted state added'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'Execution providers must populate and validate these requests.'
```

## Prerequisite

`WP-D3-GOVERNED-DEFECT-REPAIR` records the D3 scope.
