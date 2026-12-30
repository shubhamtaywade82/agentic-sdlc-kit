# WORKFLOWS.md — Agentic SDLC Kit

Status: describes the code on `main`. `pnpm run docs:check` (scripts/docs-currency.ts) fails when a
`WorkflowMode` value from `packages/contracts` is missing here or a docs path named here does not
exist. The release 0.1 text, with its milestone plan, is kept in docs/archive/WORKFLOWS-0.1.md.

## 1. Workflow modes

```ts
// packages/contracts/src/workflow/workflow.ts
type WorkflowMode = 'app' | 'feature' | 'fix' | 'refactor' | 'review';
```

| Mode | Entry | What runs today |
| --- | --- | --- |
| `feature` | `kit feature <id> …`, `/kit-feature` in Claude Code | The evidence-gated TDD engine (§4, §10) |
| `fix` | `kit fix <issue-id> …`, `/kit-fix` in Claude Code | The same engine as `feature`, regression test first (§6) |
| `review` | `kit review start\|collect\|analyze\|resolve\|verify\|status` | Evidence-gated code review (§8) |
| `app` | `kit new` | Scaffolds a new application: baseline architecture ADR, profile and initial spec (§5) |
| `refactor` | `kit refactor` | Prints refactoring guidance; not an engine-driven run (§7) |

`kit optimize` prints performance-optimization guidance the same way. The user declares the mode;
the Kit does not infer it, and a behaviour change is never silently combined with a refactor.

### 1.1 Work intake (ADR-0052)

Most work is not one of these modes. `kit work route <request>` (also `kit_work_route` over MCP,
and the `session-brief` plugin's `UserPromptSubmit` hook) classifies any request into one or more
of 23 work kinds — explore, explain, research, spike, poc, design, architecture-review, feature,
extend, fix, debug, refactor, cleanup, optimize, upgrade, migrate, test-improve, document, review,
ci-fix, release, incident, chore — and returns its verification profile, maturity, risk ceiling,
recipe and applicable skills. The route is advice: it never starts a run, and only `feature` and
`fix` name the mode above that they fit. See docs/architecture/WORK_INTAKE_AND_ROUTING.md.

## 2. Workflow status state machine

```ts
type WorkflowStatus =
  | 'pending' // created, not started
  | 'in_progress' // a task is currently being executed
  | 'blocked' // waiting on approval, dependency, or external input
  | 'completed' // all tasks done and verification passed
  | 'failed'; // a task failed or verification failed
```

Allowed transitions (enforced by `packages/core/src/workflows/engine.ts`):

```
pending ──start──▶ in_progress
in_progress ──block──▶ blocked
blocked ──resume──▶ in_progress
in_progress ──complete──▶ completed
in_progress ──fail──▶ failed
blocked ──fail──▶ failed
```

`completed` and `failed` are terminal. No transition turns `failed` back into `completed` without a
new run; `packages/core/src/workflows/engine.test.ts` covers this. The status is shared by the
next-action protocol and the dashboard snapshot.

## 3. Workflow state

```ts
interface WorkflowState {
  runId: string; // stable, reproducible (not a timestamp)
  mode: WorkflowMode;
  status: WorkflowStatus;
  startedAt: string; // ISO 8601, set when transitioned to in_progress
  currentTaskId?: TaskId;
  taskHistory: Array<{ taskId: TaskId; status: CheckStatus; evidence?: string[] }>;
}
```

## 4. Feature workflow (`kit feature`)

```
kit elicit <id>                              requirements as structured blocking questions
kit elicit <id> --questions <file>           import agent-proposed questions (ADR-0064)
kit elicit <id> --check                      report gate status without asking
kit validate-spec [path]                     schema, quality and risk invariants
kit validate-plan [path]                     schema, DAG acyclicity, task references
kit feature <id> start                       validate spec and plan, create the run state
kit feature <id> red <task>                  the task's verification MUST fail as an assertion
kit feature <id> green <task>                the task's verification MUST pass
kit feature <id> refactor <task>             the suite must stay green
kit feature <id> verify                      audit chain + whole-profile verification
kit review …                                 independent, evidence-gated review (§8)
```

Clarification (ADR-0064): a new feature with no record enters `agent.clarification-proposal`
state. The agent reads the ticket, SPEC, plan and repo, then proposes questions (each with
rationale + evidence refs) via `kit elicit <id> --questions <file>`, or records an attestation
(questions: [] + non-empty basis) when there is no open ambiguity. No question without evidence
is accepted. Only proposed blocking questions are asked. An agent never answers its own blocking
question (exit 3). v1 bank-era records continue to govern via the legacy question bank.

Every transition appends a hash-chained event to the run's journal (`kit journal`), and `kit next`
tells the driving agent what the engine expects next (ADR-0021). `kit accept-changes` is the
human-only way to accept a deliberate change to a feature's criteria lock and pinned plan, spec
and profile (ADR-0033). The run state lives at `.ai-kit/state/feature-runs/<featureId>.json`.

### 4.1 Test-strength stage (`kit feature … strength`, ADR-0022)

After a task completes its Red → Green → Refactor chain, an optional strength stage measures
whether the suite would catch a regression (mutation testing), budgeted and capped:

```yaml
# .ai-kit/project.yml
verification:
  strength:
    enabled: true # opt-in; default false
    threshold: 60 # mutation score percentage
    budgetMs: 300000 # hard cap; a timeout is recorded 'incomplete'
    scope: diff # mutate the task's likelyFiles
    gateMode: warn # warn | enforce
```

- `kit feature <id> strength <task-id>` runs the stack's mutation tool, records a
  `StrengthEvidence` entry on the task and a `strength.recorded` journal event, and reports the
  score.
- `kit verify --strength` runs the same measurement standalone.
- `gateMode: enforce` makes `verify` refuse completion below threshold, or on missing or
  `incomplete` evidence. `warn` never blocks.
- The mutation score is a proxy, not proof; diff scope can miss cross-file escapes; an unparsable
  report is `incomplete`, never a guessed score.

## 5. App workflow (`kit new`)

`kit new` scaffolds a new application with a baseline architecture ADR, a profile and an initial
spec. Build the application as vertical slices, each one a feature run (§4); never ask an agent to
generate a whole production application in one pass (ADR-0006).

## 6. Fix workflow (`kit fix`)

`kit fix <issue-id>` carries no workflow of its own: it delegates to the feature engine. The
regression test must fail as an assertion (Red) before the correction is accepted (Green), then
the suite must stay green (Refactor), with the same journal and `kit next` guidance. The process:

1. Capture expected and actual behaviour.
2. Reproduce the bug with a regression test that fails as an assertion.
3. Implement the smallest valid correction.
4. Run focused tests, then whole-profile verification.
5. Review the diff and record the result.

## 7. Refactor and optimize guidance

`kit refactor` and `kit optimize` print workflow guidance; neither is an engine-driven run or a
host slash command yet. The refactoring guidance: identify current behaviour, discover callers,
add characterization tests where needed, change structure in small increments, and run the
regression tests after each increment.

## 8. Review workflow (`kit review`)

`kit review` runs evidence-gated code review through `start`, `collect`, `analyze`, `resolve`,
`verify` and `status`. Review runs are stored under the state root's `reports/reviews/`.

## 9. Cross-cutting standards (apply to every workflow)

### A. Every task is independently verifiable

A task has an ID, a description, acceptance criteria, a verification procedure, dependencies,
likely affected files, estimated scope, a risk classification and a completion status. No task is
accepted because it appears complete.

### B. Definition of Done

| Dimension | Completion requirement |
| --- | --- |
| Requirements | Acceptance criteria satisfied |
| Architecture | Consistent with approved boundaries |
| Implementation | No unrelated changes |
| Tests | Required tests executed successfully |
| Regression | Relevant existing behaviour verified |
| Quality | Lint and typecheck pass where configured |
| Security | Relevant security checks completed |
| Documentation | Updated where behaviour or contracts changed |
| Review | Independent review completed |
| Evidence | Verification report persisted |

### C. Keep agent context small

A root instruction file is short. Procedures live in on-demand skills. Path-scoped rules live next
to the code they govern. Scripts handle deterministic checks.

### D. Separate deterministic and AI-driven work

| Activity | Mechanism |
| --- | --- |
| Requirements analysis | AI-assisted, with `kit validate-spec` |
| Task planning | AI plus `kit validate-plan` |
| Secret scanning | Deterministic scanner (secret-guard) |
| Destructive-action approval | Policy engine and host controls |
| Tests, type checking, lint | Test runner, compiler, linter via `kit verify` |
| Verification reporting | Deterministic engine |
| Code review | Independent AI review plus static checks (`kit review`) |
| Model routing | Deterministic rules first (model-router, `kit routing`) |

The Kit does not use a model to validate a fact a deterministic program can verify.

## 10. Two ways to drive the feature workflow (ADR-0019)

The feature lifecycle has one engine, the TDD machine in `packages/core` (ADR-0018), and two ways
to drive it. Both produce the same evidence.

### Mode 2 — agent-led

An external agent or developer does each step and calls the phase gates between steps (§4).

### Mode 1 — Kit-orchestrated

```
kit feature FEATURE-001 run [--provider <id>]   # default provider: claude-code; --provider prints that it can use paid usage
```

For every pending task phase (red, then green, then refactor, in the plan's order) the
orchestrator:

1. builds one bounded `AgentExecutionRequest` (phase instructions, the task's verification
   command, the frozen policy snapshot and its hash, and the run's git worktree as the workspace);
2. executes it through the provider via the agent gateway;
3. stops if the provider reports anything other than `completed`, and records the status;
4. otherwise runs the same `runTddPhase` gate Mode 2 uses, which decides the transition and
   rejects an agent that claims success without it (`phase_gate_rejected`).

When every task has a complete chain, the orchestrator runs the same `finalizeFeatureRun`
whole-profile verification in the worktree.

**Evidence stores:** the run state lives in the worktree at
`.ai-kit/state/feature-runs/<featureId>.json`. The orchestration link lives in the main
repository at `.ai-kit/state/orchestrations/<featureId>.json`, and execution records at
`.ai-kit/state/agent-executions/`.

**Resume and cancel:** re-running `kit feature <id> run` after a cancellation or crash resumes
from the first incomplete task and phase; a completed orchestration refuses to re-run. SIGINT
aborts the in-flight execution, which is recorded `cancelled`.

**No silent fallback:** with no provider registered, `run` fails with
`AGENT_PROVIDER_NOT_CONFIGURED` (exit 3); with the provider unavailable, it fails with
`AGENT_PROVIDER_UNAVAILABLE`.
