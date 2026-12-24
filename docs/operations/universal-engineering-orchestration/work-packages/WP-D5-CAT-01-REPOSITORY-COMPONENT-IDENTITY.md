# Work package: WP-D5-CAT-01-REPOSITORY-COMPONENT-IDENTITY

```yaml
workPackageId: 'WP-D5-CAT-01-REPOSITORY-COMPONENT-IDENTITY'
roadmapStage: 'D5'
targetGate: 'D5 exit: stable repository and component identity with revision evidence'
status: 'implemented'

objective: 'Resolve stable repository and component identities for the AE-07 fixture: repo id, component id and path, base commit and tree fingerprint, with revision evidence'
nonGoals:
  - 'Contract relationship types (WP-D5-CAT-02)'
  - 'Scope classes (WP-D5-CAT-03)'
  - 'Stale index handling (WP-D5-CAT-04)'
  - 'Cross-repository code changes'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['57553b1']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['8 Roadmap execution model', '9 Required work package']
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['11.2 Work packages', '11.4 Stage exit gate']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['5 D5 work packages and sequencing', '4 AE-07 fixture selection proposal']
  - document: 'audits/AE07-FIXTURE-CONTRACT.md'
    sections: ['Selected primary pair', 'Fixture shape', 'Exclusions']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/work/'
    - 'packages/core/src/work/'
    - 'fixtures/universal-engineering-orchestration/ae07-cross-repository/'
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
  positiveScenarios: ['resolveRepositoryIdentity captures head SHA, tree fingerprint and identity (packages/core/src/work/repository-identity.test.ts)']
  negativeScenarios: ['resolveRepositoryIdentity fails closed on non-git directory']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-CAT-01: contracts RepositoryIdentity/RevisionEvidence schemas added; core resolveRepositoryIdentity + attachRepositoryIdentity implemented and tested']

riskAndGovernance:
  actionClasses: ['read (identity discovery)']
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
  - 'No implementation yet; contract and core surfaces for identity are to be designed in a subsequent slice.'
  - 'Fixture repositories are isolated copies; real developer checkouts are never inputs.'
```
