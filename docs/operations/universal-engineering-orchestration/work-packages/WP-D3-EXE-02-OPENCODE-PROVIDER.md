# Work package: WP-D3-EXE-02-OPENCODE-PROVIDER

```yaml
workPackageId: 'WP-D3-EXE-02-OPENCODE-PROVIDER'
roadmapStage: 'D3'
targetGate: 'D3 exit: single governed executor integration'
status: 'preview'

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
  providers: ['opencode CLI 1.19.6']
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
    - 'Provider runs opencode run --format json --dir <workspace>, sends the instructions on stdin, and reports completed from JSON output. Fake binary only (provider.test.ts); no CI job drives OpenCodeProvider against the real binary.'
  negativeScenarios:
    - 'Approval policy requires approval for a requested capability: needs_approval with APPROVAL_REQUIRED, nothing spawned (provider.test.ts).'
    - 'Signal already aborted: cancelled with CANCELLED, nothing spawned (provider.test.ts).'
    - 'Budget ends an idle child: timed_out with PROVIDER_TIMEOUT (provider.test.ts).'
    - 'Bypass flag (--auto, --yolo, --dangerously-skip-permissions, with or without a value) in argv: failed, nothing spawned (provider.test.ts).'
    - 'Fake binary rejects any argv other than the exact run argv and hangs on an open stdin, so a regression to either fails the positive scenario (provider.test.ts).'
  degradedScenarios: []
  recoveryScenarios: []
  rollbackScenarios: []
  acceptanceAssertions: []

riskAndGovernance:
  actionClasses: ['execution']
  networkAccess: 'not-restricted: the provider sets no egress limit and model calls leave the host'
  credentialAccess: 'inherited: the child receives the full Kit process environment (provider.ts merges process.env)'
  approvalsRequired:
    - 'requireApprovalFor capabilities that the run requests, enforced before spawn when allowAutonomousExecution is false'

rollback:
  disablementBehavior: 'Provider is optional and not registered by default'
  stateCompatibility: 'No persisted state added'

supportImpact:
  declarationBefore: 'not_advertised'
  declarationAfter: 'unchanged-until-evidence-is-reviewed'

openQuestions:
  - 'OpenCode tool permissions remain governed by OpenCode, not the Kit tool broker. Dropping --auto leaves OpenCode's own permission configuration in force: its built-in default, overlaid by `<workspace>/opencode.json` (loaded in the real-binary run) and, per strings in the 1.19.6 binary, by OPENCODE_PERMISSION and OPENCODE_CONFIG_CONTENT from the inherited environment, so a project or environment can widen it. Per the 1.19.6 source (agent.ts:119-135, read from GitHub, not executed), that ruleset allows every tool not otherwise listed, so edits and shell commands run without a Kit grant. External directory access, .env reads and doom-loop requests are asked, and headless asks are rejected. request.permissions are not yet derived into OpenCode rules.'
  - 'Owner decision 1, permission model: derive OpenCode rules from request.permissions as claude-code permission-config.ts does, with .env reads at ask or deny; or accept an autonomous mode, which needs an ADR-0020 amendment. Either way, choose the default allowlist for headless runs.'
  - 'Owner decision 2, agent access: feature orchestrate is not in HUMAN_ONLY_REGISTRY, so an agent can pass --provider opencode. Make provider choice human-only (ADR-0040 registry row plus classifier mirror), or keep it open once the fixes land.'
  - 'Owner decision 3, KIT_HOST: the child inherits the parent environment, so an undeclared invocation counts as a human. Set KIT_HOST for both providers in this change or in a follow-up.'
  - 'Owner decision 4, dispatch-governance timing: authorizeAction is called only from kit fix. Decide whether orchestrated provider runs must call it before this lands.'
  - 'Owner decision 5, guard requirement: should an OpenCode run refuse to start when the kit guard plugin is absent from the worktree, or run with that limitation recorded in the result?'
  - 'Owner decision 6, OpenCode version: 1.19.6 is the target. v2.6.7 (read from source, not executed) has --archived and a stdin grace period, so any version change needs the argv and the stdin path re-verified.'
```

## Real-binary check (OpenCode 1.19.6)

Run on 2026-12-24 with the 1.19.6 binary from a scratch HOME and workspace, a cleared environment, proxies set to 127.0.0.1:9, and a 60 s timeout. No model answered: the model call was refused with ECONNREFUSED.

- `--version` prints `1.19.6`.
- `run --format json --dir <workspace> --archived` with stdin closed exits 1 and prints the run help with no message naming the flag.
- The argv the provider builds, with stdin closed, exits 1 with "You must provide a message or a command".
- The same argv with the instructions piped reads them as the message: the log shows a session created and the message sent to the model. The model call fails with ECONNREFUSED and retries until the 60 s limit ends the process.
- Through `OpenCodeProvider.start()` with the 1.19.6 binary, the run reports `timed_out` with `PROVIDER_TIMEOUT` after the budget. The log shows the session created in the workspace given by `--dir`.

## Follow-ups (not in this change)

- M2: one kill path for abort, cancel and the budget; SIGKILL after killGraceMs (the option is stored and never read); settle on close. Until then `cancel()` reports failed, so its outcome carries PROVIDER_INTERNAL.
- M3: bound stderr to an 8 KiB tail, count it against the output bound, and report overflow as BUDGET_EXCEEDED. Overflow currently reports failed.
- M4 (rest): under `--format json` the failure cause is only in stdout `{type: 'error'}` events, so a non-zero exit is summarised as `OpenCode exited with status N.`; take the summary from that event. Reported in review; not re-verified.
- M5: failure-path tests not yet written: missing binary, non-zero exit, abort and cancel of a running child, a JSON line split across writes, a multi-byte character split across writes, and the output bound.
- M5: an opencode-conformance case that drives OpenCodeProvider against the pinned 1.19.6 binary. The existing job drives the raw CLI.
- M6: record kit guard presence in the result, or refuse to start without it (owner decision 5).
- m1: move the run executor out of start() into a helper module (start() is 72 lines; the executor is 51).
- m2: join text parts with a newline.
- m3: keep a StringDecoder and a carry-over buffer for stdout, in both providers together.
- m5: state in the result that maxToolCalls was not observed, or stream tool events.
- m6: build resume()'s result from explicit ids instead of an `as unknown as` request.
- m7: map ENOENT to an install hint, as the claude-code health check does.
- n1: delete the unreachable `if (signal.aborted) controller.abort();`.
- n2: drop the `as AgentProviderId` cast and use the schema-version constant.
- n3: rename completedHandle to settledHandle.
- Shared with claude-code and not changed here: no process-group kill, the prompt still on argv for claude-code, and env passthrough.

## Prerequisite

`WP-D3-EXE-01-EXECUTION-REQUEST` records request correlation.
