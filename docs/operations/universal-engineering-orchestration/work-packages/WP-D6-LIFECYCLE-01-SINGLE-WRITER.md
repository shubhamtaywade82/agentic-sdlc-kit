# Work package: WP-D6-LIFECYCLE-01-SINGLE-WRITER

```yaml
workPackageId: 'WP-D6-LIFECYCLE-01-SINGLE-WRITER'
roadmapStage: 'D6'
targetGate: 'D6 exit for lifecycle: consumers no longer require the superseded authority; stored work readable and continuable; duplicate writers removed or non-authoritative'
status: 'implemented'

objective: 'Confirm one work-projection writer: trace host TDD/workflow conductor state, separate host presentation state from authoritative Kit work state, migrate consumers or render host state non-authoritative, preserve historical continuation, test rollback'
nonGoals:
  - 'Routing comparison (WP-D6-ROUTING-01)'
  - 'Contract/persistence migration (WP-D6-MIGRATION-01)'
  - 'Portability declarations (WP-D6-PORTABILITY-01)'
  - 'Hardening (WP-D6-HARDENING-01)'
  - 'Support promotion (WP-D6-SUPPORT-01)'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit', 'agentic-mods']
  commitShas: ['22c11178', '43f01bb', 'b1b0137', '8a8438b0df1b695aa1f79090cf31450cbf25d571']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['12.2 Consolidation work', '12.6 Stage exit gate']
  - document: 'plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md'
    sections: ['6 D6 consolidation, portability, and support hardening']
  - document: 'audits/agentic-mods.md'
    sections: ['UEO-relevant inspection']

scope:
  repositories: ['agentic-sdlc-kit', 'agentic-mods']
  paths:
    - 'agentic-mods: mods/tdd-conductor/src/register.tsx'
    - 'agentic-mods: mods/workflow-conductor/src/register.tsx'
    - 'agentic-mods: mods/workflow-conductor/src/kit-run.ts'
    - 'agentic-mods: packages/core/src/kit-bridge.ts'
    - 'agentic-sdlc-kit: packages/contracts/src/work/'
    - 'agentic-sdlc-kit: packages/core/src/work/'
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'automatic retirement of the host conductor'
    - 'destructive Git operations'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'Host TDD phase and workflow run state remain readable after migration'
    - 'Historical work continues'
  migrationRequirements: []

verification:
  positiveScenarios: ['assertSingleWriter passes with one authoritative writer per scope (packages/core/src/work/work-projection.test.ts)']
  negativeScenarios: ['two authoritative writers for same scope detected', 'duplicate authority across scopes detected']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions:
    - 'D6-LIFECYCLE-01: WorkProjection/SingleWriterAssertion contracts + assertSingleWriter implemented and tested (Kit side).'
    - 'D6-LIFECYCLE-01: Mods TDD host phase now uses the gate atom as its single host store, with legacy phase read only as historical fallback.'
    - 'D6-LIFECYCLE-01: Historical continuation and gate precedence are covered by mods/tdd-conductor/tests/guards.test.ts.'

riskAndGovernance:
  actionClasses: ['read (audit)', 'write (migration)']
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
  - 'Trace host TDD/workflow conductor state writes (host store atom gate/phase, kitRun) vs Kit authoritative run state.'
  - 'Determine which host state is presentation-only vs authoritative.'
  - 'Design migration and rollback; test historical continuation.'
```
