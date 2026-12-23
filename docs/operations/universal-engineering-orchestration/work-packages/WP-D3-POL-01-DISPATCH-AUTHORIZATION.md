# Work package: WP-D3-POL-01-DISPATCH-AUTHORIZATION

```yaml
workPackageId: 'WP-D3-POL-01-DISPATCH-AUTHORIZATION'
roadmapStage: 'D3'
targetGate: 'D3 exit: dispatch governance (action classes, approvals) for governed defect repair'
status: 'implemented'

objective: 'Add a pure action-authorization boundary for governed defect repair, with allowed, denied and approval-required outcomes and exact-action approval binding that invalidates on material change'
nonGoals:
  - 'Repository and path scope enforcement at execution (D3-POL-02)'
  - 'Subprocess, network and credential effect evaluation (D3-POL-03)'
  - 'Cancellation, timeout, crash recovery or retry variants (D3-REC-02 to D3-REC-04)'
  - 'Cross-repository work'
  - 'Support declarations beyond Designed'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['9c273f4a41963a847c116afb5311a30ff9adcca9']
  activePullRequests: []
  existingBranch: 'feat/ueo-d3-dispatch-auth'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'pnpm lint'
    - 'packages/core action-authorization.test.ts: 8 passed'
    - 'packages/cli fix.test.ts: 20 passed'
    - 'packages/cli ae02-defect-repair.test.ts: 16 passed'
    - 'packages/core full suite: 2240 passed, 1 expected fail, 1 skipped'
    - 'packages/cli full suite: 1083 passed, 4 skipped'
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-POL-01, D3-APR-01)', '9.3 Required scenarios']
  - document: 'GOVERNANCE_AND_AUTONOMY_MODEL.md'
    sections: ['7 Action model', '9 Action authorization request', '9.1 Canonical action identity', '10 Policy evaluation', '12 Approval model', '17 Delegation, fallback, and recovery governance']
  - document: 'UNIVERSAL_WORK_CONTRACTS.md'
    sections: ['11.3 Dispatch invariants', '16.3 PolicyDecision', '16.4 ApprovalRecord']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/action-authorization.ts'
    - 'packages/core/src/work/action-authorization.test.ts'
    - 'packages/core/src/work/index.ts'
    - 'packages/cli/src/commands/fix.ts'
    - 'packages/cli/src/commands/fix.test.ts'
  providers: []
  allowedActions:
    - 'evaluate an action authorization request through decideOperation'
    - 'bind an approval to a canonical action digest'
    - 'refuse or block dispatch before any effect'
  prohibitedActions:
    - 'weakening an existing test to obtain a pass'
    - 'reporting a governed repair as verified without evidence'
    - 'merge, push, publish, or release'

implementation:
  contracts: []
  recipes: ['fix (verification: regression-test; governed run: fix)']
  capabilities: []
  compatibilityRequirements:
    - 'kit fix keeps its existing repository-precondition and delegation behaviour'
    - 'older baselines and run state remain readable'
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'Bounded in-scope action is ALLOW (action-authorization.test.ts)'
    - 'Privileged action with an exact, unexpired, unspent approval is ALLOW (action-authorization.test.ts)'
  negativeScenarios:
    - 'Action outside contract paths is DENY (action-authorization.test.ts)'
    - 'Privileged action without approval is ASK (action-authorization.test.ts)'
    - 'Approval whose digest does not match a changed action is rejected (action-authorization.test.ts)'
    - 'Expired approval is rejected (action-authorization.test.ts)'
    - 'Reused approval is rejected (action-authorization.test.ts)'
    - 'kit fix refuses outside a git repository (fix.test.ts)'
  degradedScenarios:
    - 'Missing approval payload leaves the action blocked with ASK, never ALLOW'
  recoveryScenarios:
    - 'not yet designed'
  rollbackScenarios:
    - 'not yet designed'
  acceptanceAssertions:
    - 'No acceptance assertion changed; AE-02 remains 16/16 passed (AR-0020)'

riskAndGovernance:
  actionClasses:
    - 'write (defect repair dispatch)'
    - 'privileged mutation (orchestrated run, approval-gated)'
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired:
    - 'orchestrated kit fix ... run actions, until an exact unexpired unspent approval is supplied'

rollback:
  disablementBehavior: 'kit fix returns to delegating without the authorization preflight only if this boundary is removed'
  stateCompatibility: 'approval spend ledger is additive local Kit state; absence is treated as no spent approvals'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'Approval presentation and issuance remain host responsibilities; this slice evaluates and binds approvals but does not issue them.'
  - 'Repository and path scope enforcement at execution is D3-POL-02.'
  - 'Cancellation, retry and executor-interruption variants remain unexercised.'
```

## Prerequisite

`kit fix` already checks repository preconditions before dispatch (`AR-0019`). The autonomy engine (`decideOperation`) remains the policy authority; this work package adds the action request, canonical digest, approval binding and dispatch preflight around it.
