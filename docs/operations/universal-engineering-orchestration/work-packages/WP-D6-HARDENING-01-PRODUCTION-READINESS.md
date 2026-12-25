# Work package: WP-D6-HARDENING-01-PRODUCTION-READINESS

```yaml
workPackageId: 'WP-D6-HARDENING-01-PRODUCTION-READINESS'
roadmapStage: 'D6'
targetGate: 'D6 exit for hardening: production-readiness tests for declared scope'
status: 'implemented'

objective: 'Production-readiness tests only for declared scope: sandbox escape and path traversal, network and credential isolation, secret redaction, artifact retention and recovery, provider revocation and quarantine, policy-cache outage, approval expiry and revocation, audit-journal recovery, resource and budget exhaustion, large-repository performance, backup and restore, migration and rollback drills'
nonGoals:
  - 'Lifecycle single-writer (WP-D6-LIFECYCLE-01)'
  - 'Portability declarations (WP-D6-PORTABILITY-01)'
  - 'Any support declaration beyond tested scope'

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
    sections: ['12.4 Production-readiness hardening', '12.6 Stage exit gate']

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'waiving gaps rather than listing them as limitations'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['assessHardening ok when all checks pass (packages/core/src/work/hardening-check.test.ts)']
  negativeScenarios: ['not ok when a check fails', 'not ok when a check not-run', 'not ok when no checks']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D6-HARDENING-01: HardeningCheck/HardeningAssessment contracts + assessHardening + hardening assessment harness implemented and tested']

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
  - 'No hardening tests exist yet; gaps must be listed as limitations, not waived.'
```
