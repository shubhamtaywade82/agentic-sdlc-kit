# Work package: WP-D5-AE07-CROSS-REPOSITORY

```yaml
workPackageId: 'WP-D5-AE07-CROSS-REPOSITORY'
roadmapStage: 'D5'
targetGate: 'D5 exit: AE-07 cross-repository scenario end to end'
status: 'implemented'

objective: 'Coordinate a cross-repository, cross-skill-pack change with per-component outcomes and an aggregate outcome that is partial when any required component is unverified'
nonGoals:
  - 'Atomic cross-repository delivery'
  - 'Live AMK integration (unverified; test double used)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['b925b23b']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-07']
    sections: ['10.7 AE-07', '11 Universal negative and degraded test matrix']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['4 AE-07 fixture selection proposal', '5 D5 work packages and sequencing']
  - document: 'audits/AE07-FIXTURE-CONTRACT.md'
  - document: 'audits/AE07-SKILL-PROVIDER-DECISION.md'

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/cli/src/application/work/ae07-cross-repository.test.ts'
    - 'fixtures/universal-engineering-orchestration/ae07-cross-repository/fixture.yaml'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'atomic cross-repository delivery claims'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios:
    [
      'AE-07 harness runs 16 assertions (packages/cli/src/application/work/ae07-cross-repository.test.ts)',
    ]
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['AE-07: harness passes all 16 assertions (A01-A16)']

riskAndGovernance:
  actionClasses: ['read (scenario test)']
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
  - 'Assertions remain not_run in the fixture manifest until a recorded acceptance run (AR-0028+).'
  - 'No CLI cross-repo command exists yet; harness exercises core/contracts.'
```
