# Work package template

Copy the block below into a new file named `<WP_ID>.md`. The shape is the one defined in section 9 of the [architecture README](../../../architecture/universal-engineering-orchestration/README.md).

Do not invent repository paths, commands, or provider capabilities to fill this template. Unknown values remain unknown until inspected.

```yaml
workPackageId: "WP-EXAMPLE"
roadmapStage: "D2"
targetGate: "specific-stage-exit-gate"
status: "proposed"

objective: "One bounded developer or platform outcome"
nonGoals:
  - "Explicitly excluded work"

currentState:
  repositories: []
  commitShas: []
  activePullRequests: []
  existingBranch: "recorded-branch"
  existingWorktreeChanges: "recorded-and-preserved"
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: "UNIVERSAL_WORK_ORCHESTRATION.md"
    sections: []
  - document: "ACCEPTANCE_AND_EVALUATION_PLAN.md"
    scenarios: ["AE-01"]

scope:
  repositories: []
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions: []

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: []
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: []
  networkAccess: "none-unless-explicitly-required"
  credentialAccess: "none-unless-explicitly-authorized"
  approvalsRequired: []

rollback:
  disablementBehavior: ""
  stateCompatibility: ""

supportImpact:
  declarationBefore: "not_advertised"
  declarationAfter: "unchanged-until-evidence-is-reviewed"

openQuestions: []
```
