# Work package: WP-D5-SKP-01-CAPABILITY-SELECTION

```yaml
workPackageId: 'WP-D5-SKP-01-CAPABILITY-SELECTION'
roadmapStage: 'D5'
targetGate: 'D5 exit: granular capability selection from relevant domain packs'
status: 'implemented'

objective: 'Select granular capabilities from relevant domain packs; per-component stacks; exclude unrelated packs and agents; persona advisory only'
nonGoals:
  - 'Component workstreams (WP-D5-PLN-01)'
  - 'Outcome evaluation (WP-D5-OUT-01)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['48afe325']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['11.2 Work packages', '11.4 Stage exit gate']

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
  contracts: ['CapabilitySelectionSchema, CapabilitySelectionSetSchema']
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['selectCapabilitiesForComponent selects granular capabilities for matching stacks (packages/core/src/work/capability-selection.test.ts)']
  negativeScenarios: ['excludes unrelated packs', 'does not select persona as domain capability']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-SKP-01: capability-selection contracts + selectCapabilitiesForComponent + buildCapabilitySelectionSet implemented and tested']

riskAndGovernance:
  actionClasses: ['read (capability selection)']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'not yet designed'
  stateCompatibility: 'not yet designed'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions: []
```
