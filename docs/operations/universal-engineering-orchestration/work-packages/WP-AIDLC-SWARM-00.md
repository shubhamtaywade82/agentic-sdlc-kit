# Work package: WP-AIDLC-SWARM-00

```yaml
workPackageId: 'WP-AIDLC-SWARM-00'
roadmapStage: 'D6'
targetGate: 'D6 exit for hardening: swarm and Task execution remain explicitly out of scope'
status: 'no-action'

objective: 'Record that AI-DLC swarm/team construction and Task execution are not adopted. Kit pins ALWAYS_DENIED = [Task] and has no swarm authority.'
nonGoals:
  - 'Adopting AI-DLC invoke-swarm'
  - 'Adopting swarm checkpoints'
  - 'Adding Task execution'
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
    sections: ['1. AI-DLC feature inventory', '4. Genuine gaps', '5. Duplicate-capability warnings', '9. Prioritized implementation work packages', '10. Explicit no-action recommendations']
  - document: 'work-packages/WP-D6-LIFECYCLE-01-SINGLE-WRITER.md'
    sections: ['objective', 'prohibitedActions']

scope:
  repositories: ['agentic-sdlc-kit']
  paths:
    - 'packages/cli/src/application/agent/providers/claude-code/permission-config.ts'
  providers: []
  allowedActions:
    - 'documentation and evaluation'
  prohibitedActions:
    - 'merge, release, or deployment by the scenario run'
    - 'adding Task execution'
    - 'adding swarm runtime'

implementation:
  contracts: []
  recipes: []
  capabilities: []
  compatibilityRequirements:
    - 'ALWAYS_DENIED = [Task] remains test-pinned.'
  migrationRequirements: []

verification:
  positiveScenarios: []
  negativeScenarios: []
  acceptanceAssertions:
    - 'WP-AIDLC-SWARM-00: no swarm or Task execution capability is added.'

evaluation:
  aiDlcSurface: 'invoke-swarm directive; swarm checkpoint tests t343, t344'
  recommendation: 'No action. AI-DLC swarm capability is out of scope for the Kit programme.'

disablementBehavior: 'not applicable'
stateCompatibility: 'no change'
```

## Notes

- `invoke-swarm` is a first-class AI-DLC directive kind, but Kit has no equivalent authority.