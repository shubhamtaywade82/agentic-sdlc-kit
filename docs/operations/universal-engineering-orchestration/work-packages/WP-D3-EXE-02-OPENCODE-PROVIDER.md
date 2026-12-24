# Work package: WP-D3-EXE-02-OPENCODE-PROVIDER

```yaml
workPackageId: 'WP-D3-EXE-02-OPENCODE-PROVIDER'
roadmapStage: 'D3'
targetGate: 'D3 exit: single governed executor integration'
status: 'implemented'

objective: 'Adapt OpenCode CLI as a governed execution provider path'
nonGoals:
  - 'Fine-grained Kit policy enforcement inside OpenCode tool calls'
  - 'Support declarations beyond Designed'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['b580e4f9a6d95098c5d13a1e87abfee061b5d80e']
  activePullRequests: []
  existingBranch: 'feat/ueo-d3-execution-adapter'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/cli opencode provider.test.ts: 2 passed'
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-EXE-02)']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/cli/src/application/agent/providers/opencode'
    - 'packages/cli/src/application/agent/index.ts'
    - 'packages/cli/src/commands/feature/orchestrate.ts'
  providers: ['opencode']
  allowedActions:
    - 'start an execution through opencode run'
    - 'report completed, failed, cancelled, or timed_out honestly'
  prohibitedActions:
    - 'merge, push, publish, or release'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: ['provider is registered only when --provider opencode is requested']
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'Provider completes a run from JSON output (provider.test.ts)'
  negativeScenarios: []
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: ['execution']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'Provider is optional and not registered by default'
  stateCompatibility: 'No persisted state added'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'OpenCode tool permissions remain governed by OpenCode, not the Kit tool broker.'
```

## Prerequisite

`WP-D3-EXE-01-EXECUTION-REQUEST` records request correlation.
