# Work package: WP-D4-AE03-IMPROVE-IMPLEMENTATION

```yaml
workPackageId: 'WP-D4-AE03-IMPROVE-IMPLEMENTATION'
roadmapStage: 'D4'
targetGate: 'D4 exit, AE-03 part: an assessment that modifies nothing, a behaviour-preserving refactor with a proportionate baseline, and visible limitations'
status: 'proposed'

objective: 'Assess an existing implementation without modifying it, and on request restructure it without changing its public API, with evidence that applies to the resulting state'
nonGoals:
  - 'The optional performance variant of AE-03'
  - 'AE-04, AE-05 and AE-06'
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
    scenarios: ['AE-03']
    sections: ['10.3 AE-03', '11 Universal negative and degraded test matrix']
  - document: 'ADAPTIVE_WORKFLOW_RECIPES.md'
    sections: ['14.4 Improve an existing implementation']
  - document: 'CODE_BASELINE.md'
    sections: ['9 Scenario fixtures']
  - document: 'docs/operations/universal-engineering-orchestration/prompts/d4-single-scenario.md'
    sections: ['AE-03']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/classify.ts'
    - 'packages/core/src/work/fixtures/routing-cases.yaml'
    - 'fixtures/universal-engineering-orchestration/ae03-improve-implementation/fixture.yaml'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'modifying source for the assessment-only request'
    - 'requiring an artificial newly failing feature test because the work is a refactor'
    - 'unrelated cleanup in the same change'
    - 'a performance claim from code inspection alone'
    - 'merge, release, or deployment by the scenario run'

implementation:
  contracts: []
  recipes: ['refactor (verification: characterization; ceiling R2 on main)']
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['AE-03 assessment-only request: not run', 'AE-03 refactor request: not run']
  negativeScenarios:
    [
      'unrelated cleanup in the same change: not run',
      'performance claim from inspection alone: not run',
      'artificial failing feature test demanded: not run',
    ]
  degradedScenarios:
    [
      'missing baseline shown as a limitation: not run',
      'missing compatibility check shown as a limitation: not run',
    ]
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-03: 11 assertions (AE-03-A01 to AE-03-A11), all not_run']

riskAndGovernance:
  actionClasses: ['read (assessment)', 'write (refactor)']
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
  - 'Which repository AE-03 runs against has not been selected (the fixture says repository unknown).'
  - "The assessment request 'Assess whether this service is unnecessarily complex.' matches no routing rule on main: classifyWork returns explore at confidence 0.2 with the default signal. The refactor request routes to refactor (0.5)."
  - 'requiredClaims has not been designed.'
  - 'No harness loads the AE-03 manifest, and no WorkOutcome record exists on main, so no outcome assertion can pass yet.'
```

## Prerequisite

D3 (WP-D3-GOVERNED-DEFECT-REPAIR) is proposed and its exit evidence does not exist. The first slice of this package is routing only. The assessment request already lands on a read-only route (explore, ceiling R0), but only through the default rule. The fixture expects architecture-review or refactor. The slice adds a corpus case for the assessment request, failing first, and then the rule that routes it.
