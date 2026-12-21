# Work package: WP-D2-READ-ONLY-EXPLANATION

```yaml
workPackageId: 'WP-D2-READ-ONLY-EXPLANATION'
roadmapStage: 'D2'
targetGate: 'D2 exit: AE-01, actual no-change verification, progressive context, minimum capability selection, and optional-provider degradation'
status: 'proposed'

objective: 'Demonstrate a governed read-only explanation of a real repository, with evidence-backed answers and no repository changes'
nonGoals:
  - 'Defect repair or any other write to a repository'
  - 'Cross-repository work'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['9e26fa8']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'recorded separately for the selected repository'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'README.md'
    sections:
      [
        '7 Progressive document-loading guide',
        '8 Roadmap execution model',
        '9 Required work package',
      ]

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'any write to the repository being explained'
    - 'merge, push, publish, or release'
    - 'destructive Git operations'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['AE-01: not run']
  negativeScenarios: ['an accidental write attempt is blocked: not run']
  degradedScenarios: ['an optional provider is unavailable: not run']
  recoveryScenarios: ['context loading fails and the work recovers or reports honestly: not run']
  rollbackScenarios: ['not applicable to a read-only scenario; confirm when the recipe is designed']
  acceptanceAssertions: ['AE-01: not run']

riskAndGovernance:
  actionClasses: ['read-only inspection']
  networkAccess: 'none-unless-explicitly-required'
  credentialAccess: 'none-unless-explicitly-authorized'
  approvalsRequired:
    - 'selection of the repository to explain'
    - 'any capability that is not read-only'

rollback:
  disablementBehavior: 'not applicable while the package is read-only; confirm when implemented'
  stateCompatibility: 'no stored state is planned'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'The fixture manifest at fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml is not runnable; no harness loads it.'
  - 'The read-only explanation recipe has not been designed against ADAPTIVE_WORKFLOW_RECIPES.md.'
  - 'How a write attempt would be detected and blocked has not been designed.'
  - "The fixture's pinned commit SHA is recorded in the manifest when it is made runnable."
  - 'The first run (AR-0002) was performed by hand and is not yet reproducible from the fixture manifest.'
  - 'The second run (AR-0003) was performed by the harness and is reproducible from the fixture manifest.'
```

## Selected repository

`agentic-sdlc-kit`, at commit `9e26fa8` on its `main` branch, selected on 2026-12-21. Rationale and alternatives in `docs/operations/universal-engineering-orchestration/audits/AE01-SELECTION.md`.

## Status note

**Proposed only.** This work package depends on the D1 exit evidence, which does not exist yet, and nothing has been implemented for it.

## Prerequisite

The D1 exit evidence in [WP-D1-CONTRACT-FOUNDATION](WP-D1-CONTRACT-FOUNDATION.md) must exist before work starts on this package.
