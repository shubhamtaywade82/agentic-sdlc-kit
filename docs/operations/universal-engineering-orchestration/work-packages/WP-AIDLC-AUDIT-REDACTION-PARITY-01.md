# Work package: WP-AIDLC-AUDIT-REDACTION-PARITY-01

```yaml
workPackageId: 'WP-AIDLC-AUDIT-REDACTION-PARITY-01'
roadmapStage: 'D6'
targetGate: 'D6 exit for hardening: redaction parity fixtures pass without a second redaction policy'
status: 'implemented'

objective: 'Add parity fixtures and built-in detection coverage for the AI-DLC secret shapes, using the existing Kit redactor and detection rules only. No second redaction policy or scanner authority is introduced.'
nonGoals:
  - 'Replacing Kit redaction with AI-DLC masking'
  - 'Importing AI-DLC as a runtime dependency'
  - 'Swarm or team construction'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['e1c7837a']
  activePullRequests: ['shubhamtaywade82/agentic-sdlc-kit#568']
  existingBranch: 'docs/aidlc-pattern-adoption-audit'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'audits/AIDLC-PATTERN-ADOPTION.md'
    sections: ['1. AI-DLC feature inventory', '5. Duplicate-capability warnings', '7. Security and governance implications', '9. Prioritized implementation work packages']
  - document: 'work-packages/WP-D6-HARDENING-01-PRODUCTION-READINESS.md'
    sections: ['objective', 'verification', 'prohibitedActions']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/secret-guard/detection-rule.ts'
    - 'packages/core/src/secret-guard/'
  providers: []
  allowedActions:
    - 'additive built-in detection rules'
    - 'parity tests'
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'creating a second redaction policy'
    - 'waiving gaps rather than listing them as limitations'

implementation:
  contracts:
    - 'Built-in detection rules extended for AI-DLC secret shapes not already covered.'
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'Existing detection and redaction tests remain green.'
  migrationRequirements: []

verification:
  positiveScenarios:
    - 'AI-DLC secret samples are redacted by the existing Kit redactor.'
    - 'The redactor remains idempotent after parity additions.'
  negativeScenarios:
    - 'Clean text remains unchanged.'
    - 'Oversized input is withheld, not passed through.'
  acceptanceAssertions:
    - 'WP-AIDLC-AUDIT-REDACTION-PARITY-01: AI-DLC secret shapes are redacted by Kit without a second policy.'

disablementBehavior: 'not applicable'
stateCompatibility: 'additive detection rules'
```

## Notes

- Parity is achieved by extending Kit's existing built-in detection rules, not by importing or duplicating AI-DLC masking.