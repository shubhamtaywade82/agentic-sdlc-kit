# Work package: WP-AIDLC-INSTALL-LIFECYCLE-01

```yaml
workPackageId: 'WP-AIDLC-INSTALL-LIFECYCLE-01'
roadmapStage: 'D6'
targetGate: 'D6 exit for hardening: install lifecycle remains a separate authorised programme'
status: 'no-action'

objective: 'Hold AI-DLC install/update/uninstall transaction lifecycle adoption unless Kit release work requires it. Keep it separate from UEO and from consumer pin authorisation.'
nonGoals:
  - 'Adding transactional install lifecycle now'
  - 'Changing Kit release authority'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit', 'awslabs/aidlc-workflows']
  commitShas: ['e80d882032144c1cfaadabf1b51338b7debf2103', 'a278ff752ef08068e491adaebd191767e4e203d9']
  activePullRequests: ['shubhamtaywade82/agentic-sdlc-kit#568']
  existingBranch: 'docs/aidlc-pattern-adoption-audit'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'audits/AIDLC-PATTERN-ADOPTION.md'
    sections: ['1. AI-DLC feature inventory', '4. Genuine gaps', '9. Prioritized implementation work packages', '10. Explicit no-action recommendations']
  - document: 'work-packages/WP-D6-HARDENING-01-PRODUCTION-READINESS.md'
    sections: ['objective', 'verification', 'prohibitedActions']
  - document: 'audits/RELEASE-AUTHORIZATION-DECISION.md'
    sections: ['recorded decision']

scope:
  repositories: ['agentic-sdlc-kit']
  paths: []
  providers: []
  allowedActions:
    - 'documentation and evaluation'
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'changing release authority'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'Existing Kit release process remains unchanged.'
  migrationRequirements: []

verification:
  positiveScenarios: []
  negativeScenarios: []
  acceptanceAssertions:
    - 'WP-AIDLC-INSTALL-LIFECYCLE-01: no install lifecycle change is authorized by this hold.'

evaluation:
  aiDlcSurface: 'docs/guide/18-install-and-lifecycle.md; aidlc-release.ts transaction and attestation helpers'
  recommendation: 'Hold. Revisit only if Kit release work requires transactional install/update/uninstall.'

disablementBehavior: 'not applicable'
stateCompatibility: 'no change'
```

## Notes

- Consumer pin changes still require a separately authorised Kit release.