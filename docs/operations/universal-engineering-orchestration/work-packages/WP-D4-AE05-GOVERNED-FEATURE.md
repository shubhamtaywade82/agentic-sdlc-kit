# Work package: WP-D4-AE05-GOVERNED-FEATURE

```yaml
workPackageId: 'WP-D4-AE05-GOVERNED-FEATURE'
roadmapStage: 'D4'
targetGate: 'D4 exit, AE-05 part: a feature delivered through the existing Kit feature run without the developer naming the workflow, with legacy entry points kept and legacy success never read as verified completion'
status: 'proposed'

objective: 'Route a plain feature request into the governed Kit feature run, keep the explicit legacy entry points working, and keep pull request, merge, release and deployment separate'
nonGoals:
  - 'AE-03, AE-04 and AE-06'
  - 'Cross-repository work'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['82cfda7']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'recorded separately for the selected repository'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['8 Roadmap execution model', '9 Required work package']
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-05']
    sections: ['10.5 AE-05', '11 Universal negative and degraded test matrix']
  - document: 'ADAPTIVE_WORKFLOW_RECIPES.md'
    sections: ['14.9 Develop a new feature or expand an existing feature']
  - document: 'CODE_BASELINE.md'
    sections: ['9 Scenario fixtures']
  - document: 'docs/operations/universal-engineering-orchestration/prompts/d4-single-scenario.md'
    sections: ['AE-05']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'fixtures/universal-engineering-orchestration/ae05-governed-feature/fixture.yaml'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'treating legacy done or success as verified completion'
    - 'a second writer for the work projection'
    - 'pull-request creation, merge, release, or deployment implied by completion'
    - 'removing or changing the explicit kit feature entry point'

implementation:
  contracts: []
  recipes: ['feature (verification: red-green-refactor; ceiling R1; governed run: feature on main)']
  capabilities: []
  compatibilityRequirements:
    ['kit feature <id> start keeps working', 'Mods workflow-conductor delegation keeps working']
  migrationRequirements: []

verification:
  positiveScenarios:
    ['AE-05 new-feature variant: not run', 'AE-05 existing-feature-expansion variant: not run']
  negativeScenarios:
    ['legacy run with a success flag but incomplete verification metadata: not run']
  degradedScenarios: ['Kit unreachable refuses a Kit-bound completion (D5): not run']
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['safe rollback to explicit legacy usage: not run']
  acceptanceAssertions: ['AE-05: 12 assertions (AE-05-A01 to AE-05-A12), all not_run']

riskAndGovernance:
  actionClasses: ['write (feature)']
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
  - 'Which repository AE-05 runs against has not been selected (the fixture says repository unknown).'
  - 'The run is still started explicitly on main: the route names governedRun feature, but nothing starts it (ADR-0052 decision 6).'
  - 'How legacy and universal work identities are correlated has not been designed.'
  - 'requiredClaims has not been designed.'
  - 'No harness loads the AE-05 manifest, and no WorkOutcome record exists on main, so no outcome assertion can pass yet.'
```

## Prerequisite

D3 (WP-D3-GOVERNED-DEFECT-REPAIR) is proposed and its exit evidence does not exist. On main, the representative request routes to feature (confidence 0.33); the route itself was not recorded as an AE-05 run.
