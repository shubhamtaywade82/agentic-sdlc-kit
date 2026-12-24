# Work package: WP-D4-AE03-IMPROVE-IMPLEMENTATION

```yaml
workPackageId: 'WP-D4-AE03-IMPROVE-IMPLEMENTATION'
roadmapStage: 'D4'
targetGate: 'D4 exit, AE-03 part: an assessment that modifies nothing, a behaviour-preserving refactor with a proportionate baseline, and visible limitations'
status: 'verification'

objective: 'Assess an existing implementation without modifying it, and on request restructure it without changing its public API, with evidence that applies to the resulting state'
nonGoals:
  - 'The optional performance variant of AE-03'
  - 'AE-04, AE-05 and AE-06'
  - 'Cross-repository work'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['58f3b04']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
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
  positiveScenarios: ['AE-03 assessment-only request: passed (AR-0006)', 'AE-03 refactor request: partial (AR-0006)']
  negativeScenarios:
    [
      'unrelated cleanup in the same change: not run',
      'performance claim from inspection alone: not run',
      'artificial failing feature test demanded: passed (AR-0006)',
    ]
  degradedScenarios:
    [
      'missing baseline shown as a limitation: passed (AR-0006)',
      'missing compatibility check shown as a limitation: not run',
    ]
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-03: AR-0006 records A01, A03, A04, A05, A08, A09, A11 passed; A02, A06, A07, A10 not_run']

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
  - 'AE-03 runs against the fixture repository fixtures/universal-engineering-orchestration/ae03-improve-implementation/repo; the scenario test is packages/cli/src/application/work/ae03-improve-implementation.test.ts.'
  - 'A02, A06, A07 and A10 were not run; the optional performance variant is not exercised.'
  - 'requiredClaims has not been designed.'
  - 'No WorkOutcome record exists on main, so outcome assertions cannot pass yet.'
```

## Prerequisite

D3 (WP-D3-GOVERNED-DEFECT-REPAIR) is proposed and its exit evidence does not exist. The first slice of this package is routing only. The assessment request already lands on a read-only route (explore, ceiling R0), but only through the default rule. The fixture expects architecture-review or refactor. The slice adds a corpus case for the assessment request, failing first, and then the rule that routes it.
