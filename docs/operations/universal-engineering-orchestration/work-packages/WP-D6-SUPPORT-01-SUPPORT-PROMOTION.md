# Work package: WP-D6-SUPPORT-01-SUPPORT-PROMOTION

```yaml
workPackageId: 'WP-D6-SUPPORT-01-SUPPORT-PROMOTION'
roadmapStage: 'D6'
targetGate: 'D6 exit for support: coverage and user documentation match current evidence'
status: 'implemented'

objective: 'Support promotion package: named owner, exact scope, current runs, component revisions, failure/recovery evidence, limitations, compatibility/migration docs, rollback, user-visible reporting, evaluation results. Create coverage YAML only from this evidence.'
nonGoals:
  - 'Promoting anything beyond tested scope'
  - 'Any support declaration without evidence'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['667ca716']
  activePullRequests: []
  existingBranch: 'main'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'IMPLEMENTATION_ROADMAP.md'
    sections: ['12.5 Support-promotion requirements', '12.6 Stage exit gate']

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions: []
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'support declaration without evidence'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements: []
  migrationRequirements: []

verification:
  positiveScenarios: ['assessSupport ok when all declarations have evidence and owner (packages/core/src/work/support-declaration.test.ts)']
  negativeScenarios: ['not ok when a declaration lacks evidence', 'not ok when no declarations']
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: ['D6-SUPPORT-01: SupportDeclaration/SupportAssessment contracts + assessSupport + harness + coverage record (cross-repository-coordination.yaml, not_advertised) with named owner implemented']

riskAndGovernance:
  actionClasses: ['read (audit)']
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
  - 'Coverage record `lifecycle-single-writer.yaml` exists; support remains not_advertised.'
  - 'Support promotion only with current test-run references and component revisions.'
```
