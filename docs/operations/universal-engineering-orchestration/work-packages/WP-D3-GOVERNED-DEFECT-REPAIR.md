# Work package: WP-D3-GOVERNED-DEFECT-REPAIR

```yaml
workPackageId: "WP-D3-GOVERNED-DEFECT-REPAIR"
roadmapStage: "D3"
targetGate: "D3 exit: AE-02, dirty-worktree preservation, dispatch governance, regression evidence, unavailable-test behavior, cancellation, retry, and recovery"
status: "proposed"

objective: "Prove governed defect repair with work preservation, dispatch governance, regression evidence, and recovery"
nonGoals:
  - "Cross-repository work"
  - "New feature development"
  - "Support declarations beyond Designed"

currentState:
  repositories: []
  commitShas: []
  activePullRequests: []
  existingBranch: "unknown"
  existingWorktreeChanges: "unknown"
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: "README.md"
    sections: ["6.4 Keep contracts minimal", "8 Roadmap execution model", "9 Required work package"]
  - document: "ADAPTIVE_WORKFLOW_RECIPES.md"
    sections: ["14.3 Diagnose and repair a defect"]
  - document: "GOVERNANCE_AND_AUTONOMY_MODEL.md"
    sections: ["Action authorization", "Autonomy classes", "Effective permissions", "Approvals", "Fail-safe behavior"]
  - document: "ACCEPTANCE_AND_EVALUATION_PLAN.md"
    sections: ["10.2 AE-02", "11 Universal negative and degraded test matrix"]

scope:
  repositories: []
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions:
    - "deleting unrelated changes"
    - "weakening a test merely to obtain a pass"
    - "treating an agent statement as test evidence"
    - "reporting verified repair when verification was unavailable"
    - "merge, push, publish, or release"
    - "destructive Git operations"

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ["AE-02: not run"]
  negativeScenarios: ["deleting unrelated changes: not run", "weakening a test: not run", "treating agent statement as evidence: not run"]
  degradedScenarios: ["unavailable tests: not run", "executor interruption: not run"]
  recoveryScenarios: ["recovery does not reset worktree: not run", "retry does not blindly repeat: not run"]
  rollbackScenarios: ["not yet designed"]
  acceptanceAssertions: ["AE-02: 16 assertions, all not_run"]

riskAndGovernance:
  actionClasses: ["write (defect repair)"]
  networkAccess: "none-unless-explicitly-required"
  credentialAccess: "none-unless-explicitly-authorized"
  approvalsRequired: []

rollback:
  disablementBehavior: "not yet designed"
  stateCompatibility: "not yet designed"

supportImpact:
  declarationBefore: "not_advertised"
  declarationAfter: "unchanged-until-evidence-is-reviewed"

openQuestions:
  - "Which repository AE-02 runs against has not been selected."
  - "The defect fixture has not been created."
  - "The governance dispatch (action classes, approvals) has not been designed."
  - "The retry and recovery paths have not been designed."
  - "The AE-02 fixture manifest is not runnable; no harness loads it."
```

## Prerequisite

The D0 exit evidence and D1 design are sufficient to start D3. D2 is complete at the design level. The `kit fix <BUG-ID>` command drives the TDD fix workflow.
