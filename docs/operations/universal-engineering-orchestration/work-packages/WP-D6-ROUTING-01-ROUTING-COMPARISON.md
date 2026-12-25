# Work package: WP-D6-ROUTING-01-ROUTING-COMPARISON

```yaml
workPackageId: 'WP-D6-ROUTING-01-ROUTING-COMPARISON'
roadmapStage: 'D6'
targetGate: 'D6 exit for routing: routing changes backed by comparison evidence; no retirement until all gates pass'
status: 'implemented'

objective: 'Choose one target router/authority after audit; compare existing vs replacement on identical versioned fixtures (candidate recall, selection quality, prohibited selections, context size, latency, fallback correctness); shadow decisions do no writes'
nonGoals:
  - 'Lifecycle single-writer (WP-D6-LIFECYCLE-01)'
  - 'Contract/persistence migration (WP-D6-MIGRATION-01)'
  - 'Any support declaration'
  - 'Retiring the existing router before consumers migrate'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['22b4209c']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['12.2 Consolidation work', '12.6 Stage exit gate']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['6 D6 consolidation, portability, and support hardening']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/classify.ts'
    - 'packages/core/src/work/route.ts'
    - 'packages/core/src/work/recipes/'
    - 'packages/core/src/work/capabilities/'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'retiring the existing router before comparison evidence'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios:
    [
      'evaluateRoutingComparison passes when candidate beats baseline (packages/core/src/work/routing-comparison.test.ts)',
    ]
  negativeScenarios:
    ['prohibited selections fail', 'recall drop fails', 'context size growth fails']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions:
    [
      'D6-ROUTING-01: RoutingMetrics/RoutingComparison contracts + evaluateRoutingComparison + baseline and shadow comparison harness on golden corpus implemented and tested',
    ]

riskAndGovernance:
  actionClasses: ['read (comparison)']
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
  - 'Existing router surfaces: classifyWork (packages/core/src/work/classify.ts), routeWork (route.ts), WORK_RECIPES, selectSkills (capabilities/select.ts).'
  - 'Comparison fixtures and labeling not yet designed.'
  - 'Shadow execution must do no writes, credentials, or external effects.'
```
