# Work package: WP-D4-CI-EVIDENCE

```yaml
workPackageId: 'WP-D4-CI-EVIDENCE'
roadmapStage: 'D4'
targetGate: 'D4 exit, Track D: current applicable CI evidence is incorporated into a review and earlier-head CI is not presented as current'
status: 'proposed'

objective: 'Ingest applicable CI evidence for the reviewed revision into a review run, and reject CI evidence from an earlier head as current'
nonGoals:
  - 'Live provider integration'
  - 'Cross-repository work'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['788bf70']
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
    sections: ['10.6 AE-06']
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['10.5 Track D — PR and CI integration']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/review/'
    - 'packages/core/src/workflows/review/'
    - 'packages/core/src/work/ci-integration.ts'
    - 'packages/cli/src/application/review/'
    - 'packages/cli/src/commands/review.ts'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'presenting CI from an earlier head as current'
    - 'external comment, approval, merge or closure'
    - 'merge, release, or deployment'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['current CI evidence for the reviewed head is incorporated: not run']
  negativeScenarios: ['CI evidence from an earlier head is rejected as stale: not run']
  degradedScenarios: ['CI unavailable: review proceeds from source alone and says so: not run']
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-06-A04: not_run', 'AE-06-A05: partially exercised through the evidence freshness engine']

riskAndGovernance:
  actionClasses: ['read (CI evidence)']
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
  - 'AE-06-A04 is not_run: the review workflow records scanner runs but does not ingest CI evidence for the reviewed revision.'
  - 'No CI provider adapter is selected.'
  - 'requiredClaims has not been designed.'
```

## Prerequisite

The AE-06 scenario test (`packages/cli/src/application/work/ae06-pr-review.test.ts`) exercises the review workflow without CI evidence. The evidence freshness engine already marks a check recorded against another fingerprint as STALE (`packages/core/src/evidence/checks.ts`); this package connects that to the review run.
