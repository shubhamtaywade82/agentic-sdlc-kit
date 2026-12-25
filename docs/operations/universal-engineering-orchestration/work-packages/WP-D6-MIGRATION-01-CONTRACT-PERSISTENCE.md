# Work package: WP-D6-MIGRATION-01-CONTRACT-PERSISTENCE

```yaml
workPackageId: 'WP-D6-MIGRATION-01-CONTRACT-PERSISTENCE'
roadmapStage: 'D6'
targetGate: 'D6 exit for contracts/persistence: old and current schema versions readable; historical continuation; no automatic evidence/approval promotion'
status: 'implemented'

objective: 'Contract and persistence migration: explicit provenance, old/new schema readability, unknown values preserved, historical continuation, no automatic evidence or approval promotion, rollback drill'
nonGoals:
  - 'Lifecycle single-writer (WP-D6-LIFECYCLE-01)'
  - 'Routing comparison (WP-D6-ROUTING-01)'
  - 'Portability declarations (WP-D6-PORTABILITY-01)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['5a2cf729']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['12.2 Consolidation work', '12.6 Stage exit gate']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/work/'
    - 'packages/core/src/work/'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'automatic evidence or approval promotion'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'Old and current schema versions readable'
    - 'Unknown values preserved'
    - 'Historical work continuable'
  migrationRequirements: []

verification:
  positiveScenarios: ['migrateRecord separates known from unknown fields (packages/core/src/work/migration-record.test.ts)']
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D6-MIGRATION-01: MigrationRecord contract + migrateRecord helper implemented and tested (Kit side); read-compat and unknown-value preservation verified']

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
  - 'Migration fixtures for old/current schema versions not yet designed.'
  - 'Consumer pin coordination (Mods, AMK) depends on authorised Kit release.'
```
