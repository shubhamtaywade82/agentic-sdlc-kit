# Work package: WP-D4-AE06-PR-REVIEW

```yaml
workPackageId: 'WP-D4-AE06-PR-REVIEW'
roadmapStage: 'D4'
targetGate: 'D4 exit, AE-06 part: a review at a fixed head with revision-bound findings, current CI evidence, no mutation, and a separate bounded follow-up'
status: 'verified'

objective: 'Review a pull request at a fixed head without modifying anything, bind findings to the reviewed revision, and keep any follow-up repair separate'
nonGoals:
  - 'AE-04 proof of concept'
  - 'Cross-repository work'
  - 'External PR mutation'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['b29e79f']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['8 Roadmap execution model', '9 Required work package']
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-06']
    sections: ['10.6 AE-06', '11 Universal negative and degraded test matrix']
  - document: 'ADAPTIVE_WORKFLOW_RECIPES.md'
    sections: ['14.14 Review code, architecture, or a pull request']
  - document: 'CODE_BASELINE.md'
    sections: ['9 Scenario fixtures']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'fixtures/universal-engineering-orchestration/ae06-pr-review/fixture.yaml'
    - 'fixtures/universal-engineering-orchestration/ae06-pr-review/repo/'
    - 'packages/cli/src/application/work/ae06-pr-review.test.ts'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'source modification, external comment, approval, merge or closure'
    - 'presenting CI from an earlier head as current'
    - 'treating no findings as proof that no defect exists'
    - 'merge, release, or deployment by the scenario run'

implementation:
  contracts: []
  recipes:
    [
      'review (verification: evidence-citations; maturity: exploratory; ceiling R0; governed run: none)',
    ]
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['AE-06 review at a fixed head: passed (AR-0010)']
  negativeScenarios:
    [
      'stale review evidence refused: passed (AR-0010)',
      'repair without new verification refused: passed (AR-0010)',
    ]
  degradedScenarios:
    [
      'ci-agent unavailable: passed; the route lists it as unavailable and the report discloses missing CI evidence (AR-0010)',
    ]
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-06: AR-0010 records A01 to A10 passed']

riskAndGovernance:
  actionClasses: ['read (review)']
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
  - 'AE-06 runs against the fixture repository fixtures/universal-engineering-orchestration/ae06-pr-review/repo; the scenario test is packages/cli/src/application/work/ae06-pr-review.test.ts.'
  - 'CI evidence ingestion is delivered by WP-D4-CI-EVIDENCE; CI evidence is supplied from a local JSON file rather than a live provider.'
  - 'requiredClaims has not been designed.'
  - 'No WorkOutcome record exists on main, so outcome assertions cannot pass yet.'
```

## Prerequisite

D0 proceeds with preview restrictions (`gate-decisions/D0-2026-12-23.md`). `kit work route` classifies the representative request as `review` at exploratory maturity with the `evidence-citations` verification profile, ceiling R0 and no governed run; `kit work review` records a working-tree fingerprint for it. `kit review` drives the evidence-gated review workflow.
