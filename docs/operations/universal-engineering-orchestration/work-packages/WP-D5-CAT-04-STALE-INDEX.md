# Work package: WP-D5-CAT-04-STALE-INDEX

```yaml
workPackageId: 'WP-D5-CAT-04-STALE-INDEX'
roadmapStage: 'D5'
targetGate: 'D5 exit: stale catalog and repository differences detected and reported'
status: 'implemented'

objective: 'Handle stale indexes and current local repository differences: detect changed head, tree or dirty state; refresh explicitly or report a stale-catalog limitation'
nonGoals:
  - 'Repository/component identity (WP-D5-CAT-01)'
  - 'Contract relationship types (WP-D5-CAT-02)'
  - 'Scope classes (WP-D5-CAT-03)'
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
    sections: ['5 D5 work packages and sequencing']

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
    - 'silent refresh without explicit evidence'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['detectCatalogStaleness reports not stale when recorded matches current (packages/core/src/work/stale-catalog.test.ts)']
  negativeScenarios: ['detectCatalogStaleness reports stale when HEAD changes', 'unbound when no recorded evidence']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-CAT-04: CatalogStaleness schema added; detectCatalogStaleness implemented and tested']

riskAndGovernance:
  actionClasses: ['read (staleness detection)']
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
  - 'No implementation yet; staleness detection and refresh behavior are to be designed in a subsequent slice.'
```
