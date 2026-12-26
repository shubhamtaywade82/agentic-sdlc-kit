# Work package: WP-AIDLC-VERIFY-INPUT-01

```yaml
workPackageId: 'WP-AIDLC-VERIFY-INPUT-01'
roadmapStage: 'D6'
targetGate: 'D6 exit for hardening: deterministic verification input layer feeds VerificationReport without becoming authority'
status: 'implemented'

objective: 'Add a deterministic verification input layer inspired by AI-DLC sensor manifests. It consumes versioned sensor manifests, resolves them at compile time, fires on declared write or gate events, and emits ScannerRunSummary/VerificationReport entries. It remains verification input only: it does not journal, mutate run state, decide completion, or override Kit policy.'
nonGoals:
  - 'Replacing Kit verification, review, or policy authority'
  - 'Importing AI-DLC as a runtime dependency'
  - 'Swarm or team construction'
  - 'Install/update/uninstall lifecycle'
  - 'Stage activation predicates'
  - 'Any support declaration'

currentState:
  repositories: ['agentic-sdlc-kit']
  commitShas: ['e80d882032144c1cfaadabf1b51338b7debf2103']
  activePullRequests: ['shubhamtaywade82/agentic-sdlc-kit#568']
  existingBranch: 'docs/aidlc-pattern-adoption-audit'
  existingWorktreeChanges: 'clean'
  baselineChecks: []
  preExistingFailures: []

documentsConsulted:
  - document: 'audits/AIDLC-PATTERN-ADOPTION.md'
    sections: ['1. AI-DLC feature inventory', '3. Reuse opportunities', '4. Genuine gaps', '5. Duplicate-capability warnings', '9. Prioritized implementation work packages']
  - document: 'work-packages/WP-D6-HARDENING-01-PRODUCTION-READINESS.md'
    sections: ['objective', 'verification', 'prohibitedActions']
  - document: 'work-packages/WP-D6-LIFECYCLE-01-SINGLE-WRITER.md'
    sections: ['objective', 'scope', 'prohibitedActions']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/contracts/src/verification/'
    - 'packages/core/src/verification/'
    - 'packages/core/src/work/'
  providers: []
  allowedActions:
    - 'additive contract changes'
    - 'unit and contract tests'
    - 'fixture manifests'
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'making sensor results phase evidence'
    - 'making sensor results completion authority'
    - 'waiving gaps rather than listing them as limitations'

implementation:
  contracts:
    - 'Add a versioned sensor manifest contract if needed; prefer reusing VerificationReport and ScannerRunSummary.'
    - 'Keep all changes additive and strict-schema compatible.'
    - 'Preserve old and current schema readability.'
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'Old and current verification schemas remain readable.'
    - 'No automatic evidence or approval promotion.'
  migrationRequirements:
    - 'No stored-state migration in the first slice; fixture-only manifests.'

verification:
  positiveScenarios:
    - 'A valid deterministic manifest resolves and emits a ScannerRunSummary.'
    - 'A gate-bound sensor with a verified pass feeds VerificationReport without becoming authority.'
    - 'An advisory sensor failure does not block unless policy marks it required.'
  negativeScenarios:
    - 'Unknown sensor id fails at compile time, not fire time.'
    - 'Exit 127 is recorded as noted pass/tool-unavailable, never verified pass.'
    - 'Spawn failure, timeout, bad JSON, and non-zero exits are not recorded as passed.'
    - 'A sensor result cannot be submitted as phase evidence or completion verdict input.'
  acceptanceAssertions:
    - 'WP-AIDLC-VERIFY-INPUT-01: deterministic verification input layer feeds ScannerRunSummary/VerificationReport and remains non-authoritative.'

testPlan:
  - 'Contract tests for manifest schema, severity, firing point, and truth-table outcomes.'
  - 'Core tests for compile-time resolution, gate binding, override audit, and autonomous refusal.'
  - 'Integration tests proving scanner results feed VerificationReport only.'
  - 'Negative tests for false-pass prevention and authority bypass attempts.'

disablementBehavior: 'not yet designed'
stateCompatibility: 'not yet designed'
```

## Notes

- First slice should be fixture-only and should not touch live providers.
- The AI-DLC truth table is a model for outcome classification, not an authority model.
- Any adoption must preserve `VerificationReport` rollup invariants: empty, failed, blocked, required-skipped, and all-skipped reports roll up to `blocked`, never `passed`.
- Any adoption must preserve the Kit boundary that `runStopGate` does not journal, does not change run state, and is not phase evidence.