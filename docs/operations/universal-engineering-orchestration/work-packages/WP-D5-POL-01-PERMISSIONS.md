# Work package: WP-D5-POL-01-PERMISSIONS

```yaml
workPackageId: 'WP-D5-POL-01-PERMISSIONS'
roadmapStage: 'D5'
targetGate: 'D5 exit: independent per-repository permissions and path scopes'
status: 'implemented'

objective: 'Enforce independent per-repository permissions, path scopes, credential classes, and approval binding; no cross-repository privilege accumulation or approval replay'
nonGoals:
  - 'Component workstreams (WP-D5-PLN-01)'
  - 'Contract and integration claims (WP-D5-PLN-02)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['d8ee6e65']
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
    - 'cross-repository privilege accumulation'

implementation:
  contracts: ['ComponentPermissionSchema, PermissionSetSchema, CredentialClassSchema']
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['checkPermissionIsolation passes for isolated permissions (packages/core/src/work/permission-scope.test.ts)']
  negativeScenarios: ['shared approval binding detected', 'path leakage detected', 'multiple admins detected', 'validatePermissionSet rejects violating set']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D5-POL-01: permission-scope contracts + checkPermissionIsolation + validatePermissionSet + bindApproval implemented and tested']

riskAndGovernance:
  actionClasses: ['read (permission check)']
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
