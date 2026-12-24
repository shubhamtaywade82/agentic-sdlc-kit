# Work package: WP-D3-POL-02-PATH-SCOPE

```yaml
workPackageId: 'WP-D3-POL-02-PATH-SCOPE'
roadmapStage: 'D3'
targetGate: 'D3 exit: filesystem boundary and protected-path tests'
status: 'implemented'

objective: 'Enforce repository and path scope in the action-authorization boundary, including traversal and protected-path refusal'
nonGoals:
  - 'Subprocess, network and credential effect evaluation (D3-POL-03)'
  - 'Execution-provider integration'
  - 'Support declarations beyond Designed'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['6c693c5']
  activePullRequests: []
  existingBranch: 'feat/ueo-d3-path-scope'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/core path-scope.test.ts: 5 passed'
    - 'packages/core action-authorization.test.ts: 8 passed'
    - 'packages/cli fix.test.ts: 20 passed'
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-POL-02)']
  - document: 'GOVERNANCE_AND_AUTONOMY_MODEL.md'
    sections: ['11.3 Repository and path scope']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/path-scope.ts'
    - 'packages/core/src/work/path-scope.test.ts'
    - 'packages/core/src/work/action-authorization.ts'
    - 'packages/cli/src/commands/fix.ts'
  providers: []
  allowedActions:
    - 'normalize and check paths against an allowed scope'
    - 'refuse traversal and protected paths'
  prohibitedActions:
    - 'merge, push, publish, or release'

implementation:
  contracts: []
  recipes: ['fix (verification: regression-test; governed run: fix)']
  capabilities: []
  compatibilityRequirements: ['path-scope checks are additive to withinContractPaths']
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'In-scope path is allowed (path-scope.test.ts)'
  negativeScenarios:
    - 'Traversal is denied (path-scope.test.ts)'
    - 'Protected path is denied (path-scope.test.ts)'
    - 'Out-of-scope path is denied (path-scope.test.ts)'
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: ['write (defect repair dispatch)']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'Path scope checks can be bypassed only by removing the boundary'
  stateCompatibility: 'No persisted state added'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'Symlink handling is tested at the core helper level; execution providers must still enforce their own sandbox.'
```

## Prerequisite

`WP-D3-POL-01-DISPATCH-AUTHORIZATION` provides the action boundary that calls this scope check.
