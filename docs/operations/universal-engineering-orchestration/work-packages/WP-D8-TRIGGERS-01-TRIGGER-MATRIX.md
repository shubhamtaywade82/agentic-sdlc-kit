# Work package: WP-D8-TRIGGERS-01-TRIGGER-MATRIX

```yaml
workPackageId: 'WP-D8-TRIGGERS-01-TRIGGER-MATRIX'
roadmapStage: 'D8'
targetGate: 'D8 exit: current continuing evaluation evidence exists'
status: 'implemented'

objective: 'Document and, where automation pays, implement the trigger-to-suite matrix (path filters/CI jobs or a manual workflow_dispatch evaluation entry point). Reuse existing CI rather than duplicating suites. No production credentials, no external effects.'
nonGoals:
  - 'Regression drill (WP-D8-REGRESSION-01)'
  - 'Periodic drills (WP-D8-DRILLS-01)'
  - 'Evaluation report (WP-D8-REPORT-01)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['41a9756a']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['14 (Stage D8)', '19 (Triggers)']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['8 D8 continuous evaluation and regression response']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - '.github/workflows/'
    - 'docs/operations/universal-engineering-orchestration/'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'production credentials or external effects'
    - 'duplicating existing CI suites'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: []
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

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
  - 'Trigger matrix documented; automation (path filters/CI jobs) not yet implemented.'
  - 'Manual workflow_dispatch evaluation entry point not yet created.'
```
