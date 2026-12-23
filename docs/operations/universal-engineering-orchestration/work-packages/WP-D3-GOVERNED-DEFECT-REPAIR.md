# Work package: WP-D3-GOVERNED-DEFECT-REPAIR

```yaml
workPackageId: "WP-D3-GOVERNED-DEFECT-REPAIR"
roadmapStage: "D3"
targetGate: "D3 exit: AE-02, dirty-worktree preservation, dispatch governance, regression evidence, unavailable-test behavior, cancellation, retry, and recovery"
status: "verification"

objective: "Prove governed defect repair with work preservation, dispatch governance, regression evidence, and recovery"
nonGoals:
  - "Cross-repository work"
  - "New feature development"
  - "Support declarations beyond Designed"

currentState:
  repositories: ["agentic-sdlc-kit"]
  commitShas: ["58f3b04", "5f5b89e", "684c84e", "c95f93c", "9c2e2fa", "60a7239", "92df133", "a0c62fe", "1980488", "d25e784"]
  activePullRequests: []
  existingBranch: "main"
  existingWorktreeChanges: "clean"
  baselineChecks:
    - "pnpm build"
    - "pnpm exec vitest run src/application/work/ae02-defect-repair.test.ts: 4 passed"
    - "packages/core tree-digest.test.ts: 10 passed"
    - "packages/core baseline-checks.test.ts: 4 passed"
    - "pnpm exec vitest run src/application/work/ae02-defect-repair.test.ts: 5 passed"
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
  recipes: ["fix (verification: regression-test; governed run: fix)"]
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ["AE-02 governed repair on a dirty fixture worktree: partial (AR-0005, AR-0011, AR-0012)", "pre-existing failures are distinguished from introduced failures and stay visible: passed (AR-0012)"]
  negativeScenarios: ["green before red refused: passed (AR-0005)", "stale regression evidence refused: passed (AR-0005)", "deleting unrelated changes: not run", "weakening a test: not run", "treating agent statement as evidence: not run"]
  degradedScenarios: ["unavailable tests: not run", "executor interruption: not run"]
  recoveryScenarios: ["recovery does not reset worktree: not run", "retry does not blindly repeat: not run"]
  rollbackScenarios: ["not yet designed"]
  acceptanceAssertions: ["AE-02: AR-0011 records A01, A03, A04, A09, A11 passed; AR-0012 records A05, A16 passed; AR-0013 records A15 passed; AR-0014 records A06 passed; AR-0015 records A13, A14 passed; AR-0016 records A12 passed; AR-0017 records A10 passed; AR-0018 records A07 passed; AR-0019 records A08 passed; A02 not_run"]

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
  - "AE-02 runs against the fixture repository fixtures/universal-engineering-orchestration/ae02-defect-repair/repo; the scenario test is packages/cli/src/application/work/ae02-defect-repair.test.ts."
  - "The governance dispatch (action classes, approvals) has not been designed."
  - "The retry and recovery paths have not been designed."
  - "A01 is covered (AR-0011): the read-only baseline records branch, HEAD, staged and unstaged diffs and untracked paths. A05 and A16 are covered (AR-0012): baseline checks record failing checks and the final report labels them preexisting. A15 is covered (AR-0013): recovery restores the verified checkpoint without resetting the worktree or re-running red or green, and refuses without a checkpoint. Clean-worktree, unavailable-test and executor-interruption variants are not run."
```

## Prerequisite

The D0 exit evidence and D1 design are sufficient to start D3. D2 is complete at the design level. The `kit fix <BUG-ID>` command drives the TDD fix workflow.
