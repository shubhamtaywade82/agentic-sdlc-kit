# Work package: WP-D5-CAT-03-SCOPE-CLASSES

```yaml
workPackageId: 'WP-D5-CAT-03-SCOPE-CLASSES'
roadmapStage: 'D5'
targetGate: 'D5 exit: evidence-based candidate, supported, affected, excluded and unknown scope'
status: 'implemented'

objective: 'Distinguish candidate, supported, affected, excluded and unknown scope with rationale and limitations; no complete-impact claim from incomplete discovery'
nonGoals:
  - 'Repository/component identity (WP-D5-CAT-01)'
  - 'Contract relationship types (WP-D5-CAT-02)'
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
    sections: ['Exclusions', 'Limitation to resolve before D5 exit']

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
    - 'complete-impact claims from incomplete discovery'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['classifyScope returns supported/candidate/excluded/unknown per evidence (packages/core/src/work/scope-class.test.ts)']
  negativeScenarios: ['buildScopeAssessment rejects empty rationale']
  degradedScenarios: ['inaccessible component classified unknown with limitation']
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-CAT-03: ScopeClass/ScopeEntry/ScopeAssessment schemas added; classifyScope + buildScopeAssessment implemented and tested']

riskAndGovernance:
  actionClasses: ['read (scope assessment)']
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
  - 'No implementation yet; scope classes and rationale retention are to be designed in a subsequent slice.'
  - 'Similarly named unrelated component exclusion (Kit deprecated mods/, Ruby vs TypeScript runtime) must be tested.'
```
