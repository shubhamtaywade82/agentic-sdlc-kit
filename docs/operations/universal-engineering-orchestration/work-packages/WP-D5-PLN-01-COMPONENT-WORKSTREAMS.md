# Work package: WP-D5-PLN-01-COMPONENT-WORKSTREAMS

```yaml
workPackageId: 'WP-D5-PLN-01-COMPONENT-WORKSTREAMS'
roadmapStage: 'D5'
targetGate: 'D5 exit: component workstreams and dependency edges in a cross-repo plan'
status: 'implemented'

objective: 'Implement component workstreams and dependency edges in a cross-repo plan: per-component objective, repository/path scope, preconditions, revisions; replan on new consumer discovery'
nonGoals:
  - 'Contract and integration claims (WP-D5-PLN-02)'
  - 'Independent repository permissions (WP-D5-POL-01)'
  - 'Cross-repository code changes beyond contracts/core'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['d274f2de']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['11.2 Work packages', '11.4 Stage exit gate']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['5 D5 work packages and sequencing']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/work/'
    - 'packages/core/src/work/'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'atomic cross-repository delivery claims'

implementation:
  contracts: ['WorkstreamSchema, PlanEdgeSchema, CrossRepoPlanSchema, WorkstreamScopeSchema']
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios:
    [
      'buildCrossRepoPlan builds workstreams with dependency edges (packages/core/src/work/cross-repo-plan.test.ts)',
    ]
  negativeScenarios:
    [
      'duplicate workstream id rejected',
      'unknown dependency rejected',
      'duplicate on replan rejected',
    ]
  degradedScenarios: []
  recoveryScenarios: ['replanOnNewConsumer adds a new workstream without mutation']
  rollbackScenarios: []
  acceptanceAssertions:
    [
      'D5-PLN-01: CrossRepoPlan contracts + buildCrossRepoPlan + replanOnNewConsumer implemented and tested',
    ]

riskAndGovernance:
  actionClasses: ['read (planning)']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'not yet designed'
  stateCompatibility: 'not yet designed'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'No implementation yet for D5-PLN-02 (contract/integration claims), D5-POL-01, D5-EXE-01, D5-OUT-01, D5-REC-01, D5-SKP-01.'
```
