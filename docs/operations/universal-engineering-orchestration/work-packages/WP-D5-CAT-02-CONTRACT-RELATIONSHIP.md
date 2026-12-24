# Work package: WP-D5-CAT-02-CONTRACT-RELATIONSHIP

```yaml
workPackageId: 'WP-D5-CAT-02-CONTRACT-RELATIONSHIP'
roadmapStage: 'D5'
targetGate: 'D5 exit: one revision-bound producer/consumer contract relationship with evidence'
status: 'implemented'

objective: 'Implement one revision-bound contract relationship type (producer to consumer contract consumption) with evidence (file, commit or pin, provenance); unknown relationships are rejected safely'
nonGoals:
  - 'Repository/component identity (WP-D5-CAT-01)'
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
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['11.2 Work packages', '11.4 Stage exit gate']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['5 D5 work packages and sequencing', '4 AE-07 fixture selection proposal']
  - document: 'audits/AE07-FIXTURE-CONTRACT.md'
    sections: ['Contract evidence', 'Knowledge providers']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/work/'
    - 'packages/core/src/work/'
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
  positiveScenarios: ['buildContractRelationship builds a valid revision-bound relationship (packages/core/src/work/contract-relationship.test.ts)']
  negativeScenarios: ['stale evidence commit rejected', 'self-relationship rejected', 'missing evidence file rejected']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-CAT-02: ContractRelationship schema added (contracts); buildContractRelationship + isRevisionBound implemented and tested (core)']

riskAndGovernance:
  actionClasses: ['read (relationship evidence)']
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
  - 'No implementation yet; relationship type and evidence shape are to be designed additively (versioned contracts).'
  - 'Stale pin and mismatched revision cases require fixture coverage.'
```
