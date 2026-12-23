# Work package: WP-D3-WRK-01-EXISTING-WORK-RECORD

```yaml
workPackageId: 'WP-D3-WRK-01-EXISTING-WORK-RECORD'
roadmapStage: 'D3'
targetGate: 'D3 exit, D3-WRK-01 part: the read-only baseline records the current branch, the staged and unstaged diffs, and the untracked files'
status: 'verified'

objective: 'Record the existing developer changes a read-only baseline must preserve: branch, staged diffs, unstaged diffs and untracked files'
nonGoals:
  - 'Classifying changes as relevant, unrelated or uncertain (AE-02-A02)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['15c33a4']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks:
    - 'pnpm build'
    - 'packages/core tree-digest.test.ts: 10 passed'
    - 'packages/cli ae02-defect-repair.test.ts: 4 passed'
    - 'pnpm --filter @agentic-sdlc-kit/core test: 2212 passed, 1 expected fail, 1 skipped'
    - 'pnpm --filter @agentic-sdlc-kit/cli test: 1051 passed, 4 skipped'
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections: ['8 Roadmap execution model', '9 Required work package']
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['9.2 Work packages (D3-WRK-01)']
  - document: 'ACCEPTANCE_AND_EVALUATION_PLAN.md'
    scenarios: ['AE-02']
    sections: ['10.2 AE-02']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/core/src/work/tree-digest.ts'
    - 'packages/core/src/work/index.ts'
    - 'packages/cli/src/application/work/readonly.ts'
    - 'packages/cli/src/commands/work.ts'
    - 'packages/cli/src/application/work/ae02-defect-repair.test.ts'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'resetting, stashing or cleaning developer changes'
    - 'sending local diffs to a remote service'
    - 'merge, release, or deployment'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: ['baselines written before this change stay readable']
  migrationRequirements: []

verification:
  positiveScenarios:
    [
      'AE-02-A01 baseline records branch, staged and unstaged diffs and untracked files: passed (AR-0011)',
    ]
  negativeScenarios:
    [
      'a baseline cannot be written when Git cannot report the working tree: passed (tree-digest.test.ts)',
    ]
  degradedScenarios: ['a detached HEAD is recorded as branch HEAD: passed (tree-digest.test.ts)']
  recoveryScenarios: ['not yet designed']
  rollbackScenarios: ['not yet designed']
  acceptanceAssertions: ['AE-02-A01: passed (AR-0011)']

riskAndGovernance:
  actionClasses: ['read (git status)']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired: []

rollback:
  disablementBehavior: 'not yet designed'
  stateCompatibility: 'older baselines without the working-tree record stay readable'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'The baseline stores the branch, HEAD digest, staged and unstaged patch text, changed paths with status letters, and a content digest per file; it is local Kit state under .ai-kit/state and is never sent to a remote service.'
```

## Prerequisite

D0 proceeds with preview restrictions (`gate-decisions/D0-2026-12-23.md`). `kit work readonly start` previously recorded HEAD and a content digest per file; `AR-0005` recorded `AE-02-A01` as inconclusive because diffs were not recorded. This package adds the branch, staged and unstaged patch text, changed paths with status letters and untracked paths to the baseline; `AR-0011` records `AE-02-A01` as passed.
