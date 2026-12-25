# Work package: WP-D6-PORTABILITY-01-HOST-RUNTIME

```yaml
workPackageId: 'WP-D6-PORTABILITY-01-HOST-RUNTIME'
roadmapStage: 'D6'
targetGate: 'D6 exit for portability: host/runtime support claims match runtime tests'
status: 'implemented'

objective: 'Per host/runtime portability: exact adapter/profile, reproducible environment, declared scenarios, disconnect/cancel/timeout/approval behavior, unknown contract versions, behavior differences, unsupported operations; publish host-specific declaration only after tests'
nonGoals:
  - 'Lifecycle single-writer (WP-D6-LIFECYCLE-01)'
  - 'Routing comparison (WP-D6-ROUTING-01)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['667ca716']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['12.3 Portability work', '12.6 Stage exit gate']

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'inferring host portability from shared schemas alone'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['assessPortability ok when all declared scenarios pass (packages/core/src/work/portability-profile.test.ts)']
  negativeScenarios: ['not ok when a scenario lacks a passing test', 'not ok when no scenarios declared']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D6-PORTABILITY-01: PortabilityProfile/PortabilityAssessment contracts + assessPortability implemented and tested (Kit side); host runtime tests remain']

riskAndGovernance:
  actionClasses: ['read (audit)']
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
  - 'No host/runtime portability test runs exist yet.'
  - 'Host-specific support declaration only after tests pass.'
```
