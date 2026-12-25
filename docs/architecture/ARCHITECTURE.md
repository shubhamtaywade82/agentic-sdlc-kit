# ARCHITECTURE.md — Agentic SDLC Kit

Status: describes the code on `main`. `pnpm run docs:check` (scripts/docs-currency.ts, also run by
`test:tooling` on every pull request) fails when a workspace directory, a default `kit` command or
a docs path named here drifts from the repository. The release 0.1 text (M0 + M1) is kept in
docs/archive/ARCHITECTURE-0.1.md. Where this document and an accepted ADR disagree, the ADR is
current. Boundary changes require an ADR.

## 1. System boundaries

```
 Host runtimes (Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Aider, AGY)
   │  standing instructions written by `kit host` / `kit start`
   │  MCP tools served by `kit mcp`
   │  Claude Code hooks shipped as runtime plugins (plugins/*)
   ▼
 ┌──────────────────────────────────────────────────────────────────────┐
 │ CLI  packages/cli         the `kit` executable; composes core with    │
 │                           the filesystem, subprocesses and agent      │
 │                           providers                                   │
 ├──────────────────────────────────────────────────────────────────────┤
 │ CORE packages/core        runtime-independent lifecycle logic:        │
 │                           workflows, TDD machine, evidence, policy,   │
 │                           planning, review, verification, learning    │
 ├──────────────────────────────────────────────────────────────────────┤
 │ CONTRACTS packages/contracts   types and zod schemas; imports nothing │
 └──────────────────────────────────────────────────────────────────────┘
   side packages: testing · claude-code-adapter · mod-sdk · taskview-adapter
   scaffold kept as a migration source (ADR-ECO-003): Agentic Mods packages, mods/, workflows/
```

The Kit is the lifecycle and governance authority: workflow state, the TDD machine, evidence,
policy decisions and the task journal live here. Shared durable memory is owned by
agent-memory-kit (ADR-ECO-009). The Claude Code marketplace is owned by agentic-mods
(ADR-ECO-003).

## 2. Component responsibilities

### 2.1 `packages/contracts`

Shared types and zod schemas for every other package. It imports nothing from sibling packages,
exports every public type from `src/index.ts`, and versions persistent schemas with
`schemaVersion`. Areas include workflow, planning, specification, verification, policy, review,
agent execution, control-plane ports, packs, installer, learning, evolution and ecosystem.

### 2.2 `packages/core`

Runtime-independent application logic. It imports only from `@agentic-sdlc-kit/contracts` and
never from a host SDK, `claude-code-adapter` or a model-provider SDK. Main areas:

- `workflows/` — the `WorkflowStatus` transition table (docs/workflows/WORKFLOWS.md §2), the
  hash-chained run journal, the next-action protocol behind `kit next` (ADR-0021) and the review
  run store.
- `tdd/`, `planning/`, `specification/`, `acceptance-contracts/` — the feature lifecycle: spec and
  plan validation, the Red → Green → Refactor machine, criteria locks.
- `evidence/`, `verification/`, `readiness/`, `review/` — evidence records, verification runs, the
  stop gate and evidence-gated review.
- `policy/`, `constitution/`, `autonomy/`, `secret-guard/`, `locking/` — policy evaluation, rules,
  autonomy levels, secret detection and pack locks.
- `discovery/`, `project-profile/`, `stacks/`, `packs/`, `onboard/`, `scaffolding/`,
  `host-instructions/` — repository inspection, the project profile, stack packs and host setup.
- `learning/`, `knowledge/`, `improvement/`, `measured-routing/`, `bench/` — outcome learning,
  knowledge bundles, improvement findings, routing measurements and the benchmark suite.
- `context/`, `dashboard/`, `execution/`, `agents/`, `intake/`, `elicitation/`, `recovery/`,
  `config/`, `artifacts/` — context briefs, the read-only dashboard snapshot, execution isolation
  checks and supporting stores.

### 2.3 `packages/cli`

The `kit` executable. It imports from `@agentic-sdlc-kit/core`, `@agentic-sdlc-kit/contracts`
and `@agentic-sdlc-kit/taskview-adapter`. Each command is a module under `src/commands/`;
`src/application/dispatcher.ts` is the only place that lists the default commands.
`kit --version` prints the version from `package.json`.

| Area | Commands |
| --- | --- |
| Setup | `kit start`, `kit init`, `kit bootstrap`, `kit config`, `kit mod-profile`, `kit inspect`, `kit install`, `kit uninstall`, `kit attach`, `kit host`, `kit onboard`, `kit state-root`, `kit tdd-gate`, `kit doctor`, `kit version`, `kit help` |
| Lifecycle | `kit work`, `kit feature`, `kit fix`, `kit new`, `kit refactor`, `kit optimize`, `kit review`, `kit next`, `kit elicit`, `kit import` |
| Validation and evidence | `kit validate-spec`, `kit validate-plan`, `kit accept-changes`, `kit verify`, `kit quick-check`, `kit stop-gate`, `kit journal`, `kit dashboard`, `kit cockpit`, `kit catalog`, `kit security` |
| Rules and packs | `kit rules`, `kit packs`, `kit lock`, `kit verdict-key`, `kit skills`, `kit codeintel`, `kit code` |
| Learning and memory | `kit learning`, `kit lesson`, `kit knowledge`, `kit memory`, `kit tune`, `kit improve`, `kit evolve`, `kit routing`, `kit bench` |
| Integration | `kit mcp`, `kit ecosystem`, `kit status`, `kit taskview`, `kit context`, `kit audit` |

`kit refactor` and `kit optimize` print workflow guidance; they are not engine-driven runs. Agent
execution (Mode 1, §7) lives in `src/application/agent/`.

`src/application/taskview/` implements the Kit-owned durable TaskView bridge behind
`kit taskview`: atomic bridge state under `<state-root>/state/taskview-bridge/state.json`,
per-task projection locks, a canonical-event webhook inbox, a leased projection outbox with
retry/dead-letter, marker-checked projection attempts, drift reconciliation, an HTTP receiver,
and operator status. It reads TaskView through the adapter and treats TaskView events and
toggles as invalidation or refresh signals, never as Kit completion evidence.

### 2.4 `packages/testing`

Shared test utilities: fixtures, assertions, validators, helpers and the host conformance harness
(`src/conformance/`, including the Tier C golden trace). It imports only from
`@agentic-sdlc-kit/contracts` and its test runner.

### 2.5 `packages/claude-code-adapter`

The declared boundary between a host runtime and core. It exports `RuntimeEvent`, an
`EventTranslator` interface with an identity implementation, and an `ApprovalGate` whose default
never turns a `deny` into a host allow (ADR-0009). It imports only from contracts, and no other
package imports it today: Claude Code integration runs through the runtime plugins (§2.7), the
standing instructions written by `kit host`, and `kit mcp`.

### 2.6 `packages/mod-sdk`

The Mod development framework: typed event registration, capability manifests, middleware, a
Claude Code shim and a `MockRuntime` for tests. It imports from contracts and core.

### 2.7 Runtime plugins (`plugins/`)

Claude Code plugins built from Kit code. Each imports only from contracts, mod-sdk and, for the
two guards, core; none imports the CLI or another plugin.

| Plugin | Role (from its package description) |
| --- | --- |
| plugins/sdlc-guard | Runtime governance |
| plugins/secret-guard | Secret detection |
| plugins/model-router | Model and effort routing |
| plugins/run-observer | Execution telemetry |
| plugins/stop-gate | Stop-hook quality gate (`kit stop-gate`) |
| plugins/session-brief | Session-start context injection |
| plugins/sdlc-dashboard | Claude Code pane over the read-only dashboard snapshot |

agentic-mods vendors sdlc-guard, secret-guard, model-router and run-observer; its provenance file
records the Kit commit each copy came from.

### 2.8 Agentic Mods scaffold (migration source only)

These directories hold Agentic Mods marketplace code that predates the standalone agentic-mods
repository. ADR-ECO-003 deprecates them as an authority; MOD-001 removes or delegates them. No
Kit runtime code loads them.

- `@agentic-sdlc-kit/cockpit` (packages/cockpit) is the terminal UI behind `kit cockpit` and the
  interactive `kit elicit` prompts. It is an optional peer of the CLI and ships on the kit
  release line (same version and tag).
- Scaffold packages under `@agentic-mods/*` names: packages/external-mod-adapters,
  packages/preset-resolver, packages/sdlc-bridge, packages/workflow-ui. Each is a typed stub.
- Scaffold mods, each marked "not yet enforced": mods/architecture-guard, mods/audit-visualizer,
  mods/change-contract, mods/evidence-gate, mods/pr-readiness, mods/regression-orchestrator,
  mods/release-conductor, mods/sdlc-controller, mods/tdd-conductor.
- Stage definitions (`workflow.yaml`): workflows/bug-fix, workflows/feature-development,
  workflows/refactoring, workflows/regression, workflows/release, workflows/review,
  workflows/tdd. The Kit's own lifecycle is the engine in §2.2, not these files.
- `marketplace/presets/` and `tooling/generate-marketplace/` (`marketplace:generate`,
  `marketplace:validate`).

`scripts/check-architecture.ts` still scans the scaffold, so a new import into it fails CI.

### 2.9 Durable memory boundary

ADR-ECO-009 makes agent-memory-kit the sole owner of shared durable memory, behind `MemoryPort`.
The Kit decides when memory is used and keeps lifecycle state, the task journal, evidence and
governance records. Nexum consumes memory through an adapter. The Kit's `kit memory`, `kit
learning` and `kit knowledge` stores predate that decision; moving them behind `MemoryPort` is
backlog work (KIT-012, MEM-009) and has not happened.

### 2.10 `packages/taskview-adapter` and the TaskView bridge

Project-management bridge to TaskView. The adapter package maps a TaskView task to a
`WorkRequest` with stable id `taskview:goal:<goalId>:task:<taskId>`, maps a `WorkOutcome` or
`KitCompletionVerdict` to an idempotent TaskView note and completion patch, verifies TaskView
webhook HMAC-SHA256 signatures, and wraps the TaskView task API. It imports only contracts.

`kit taskview route` is read-only and sends a TaskView task through the same `routeRequest` path
as `kit work route` without writing either side. The durable bridge in
`packages/cli/src/application/taskview/` adds `kit taskview link`, `drain`, `reconcile`, `status`,
and `serve`: links target recorded non-governed Kit `WorkOutcome` files (governed verdicts are
refused until Phase 4), queues marker-checked projections, retries from a leased outbox with
dead-letter visibility, deduplicates signed webhooks into a durable inbox, and invalidates links
when tasks vanish or move projects. `serve` only verifies and enqueues events; `drain` and
`reconcile` apply projections. TaskView owns planning fields; the Kit owns work identity,
evidence and completion verdicts. Live TaskView verification and governed verdict projection are
not yet done; the full design lives in agentic-sdlc-ecosystem (TaskView integration docs).

## 3. Data flow

### 3.1 Profile

```
kit start | kit init ─▶ core.discovery ─▶ RepositoryScan ─▶ core.project-profile ─▶ .ai-kit/project.yml
```

### 3.2 Feature run (Mode 2, agent-led)

```
kit feature <id> start ─▶ validate spec + plan ─▶ run state (.ai-kit/state/feature-runs/<id>.json)
kit feature <id> red|green|refactor <task> ─▶ core TDD machine ─▶ evidence on the task
                                          └▶ journal event (.ai-kit/journal/feature-runs/<id>.jsonl)
kit feature <id> verify ─▶ audit chain + whole-profile verification ─▶ completed | failed
```

Mode 1 (`kit feature <id> run`) drives the same machine through an agent provider (§7).

### 3.3 Approval

```
Proposed action ─▶ core policy evaluation ─▶ PolicyDecision ─▶ enforcement in the host
                                                               (runtime plugin hook)
```

Host events reach core as `RuntimeEvent` values (§2.5); core validates them at the boundary and
does not trust the host.

## 4. Trust boundaries

| Boundary | What is trusted on each side |
| --- | --- |
| Host runtime ↔ Kit | The host emits events and runs hooks. The Kit does not trust host input and validates it against contracts. |
| CLI ↔ core | The CLI passes arguments; core still validates against zod schemas. |
| Core ↔ filesystem | Kit state lives under the state root (`kit state-root`, default `.ai-kit/`). Writes elsewhere need explicit user approval. |
| Core ↔ subprocess | Verification commands run with `shell: false`, argument arrays, scoped cwd and bounded timeouts. |
| Kit ↔ agent provider | A provider's `completed` result is never sufficient; the TDD gate decides every transition (ADR-0018). Resume tokens are credentials and are stored encrypted. |

## 5. Extension points

| Extension | Mechanism |
| --- | --- |
| Command | A module under `packages/cli/src/commands/` registered in the dispatcher |
| Stack pack or project pack | Installed with `kit packs` / `kit skills`; digest-pinned in the pack lock (`kit lock`) |
| Rule | Constitution rules under `.ai-kit/constitution/rules/` (`kit rules`) |
| Host | A target in core `host-instructions/` (`kit host`) |
| Agent provider | An `AgentProvider` registered with the agent gateway (§7) |
| Runtime plugin | A directory under `plugins/` registered in `scripts/check-architecture.ts` |
| Validator | A module under `packages/testing/src/validators/` |

## 6. Architectural invariants (must not be violated without an ADR)

Enforced by `scripts/check-architecture.ts` on every pull request:

1. `contracts` imports nothing from sibling packages.
2. `core` imports only from `contracts`.
3. `cli` imports only from `core` and `contracts`, plus `cockpit` as an optional lazy import.
4. `testing` imports only from `contracts`.
5. `claude-code-adapter` imports only from `contracts`.
6. No package imports from a sibling's `dist/`.
7. Only the external-MCP layer and the Kit's MCP server import `@modelcontextprotocol/*`
   (ADR-0029, checked over the whole repository by `scripts/sdk-boundary.ts`).
8. `mod-sdk` imports only from `contracts` and `core`; each plugin imports only from its allow-list
   (§2.7) and never from the CLI or another plugin.
9. `*.test.ts` files may also import `@agentic-sdlc-kit/testing` (ADR-0019 §4).

Carried from accepted ADRs:

10. `packages/core` never imports a provider SDK; agent execution sits behind the `AgentProvider`
    interface (ADR-0019 §6).
11. No destructive operation runs without explicit approval.
12. No timestamp or random ID is emitted into a build artifact.

## 7. Agent execution modes (ADR-0019)

The Kit has two ways to drive ONE deterministic workflow engine; they never become two
implementations.

| | Mode 2 — agent-led | Mode 1 — Kit-orchestrated |
| --- | --- | --- |
| Who drives | An external agent or developer between steps | The Kit, end to end |
| Entry | `kit feature <id> start\|red\|green\|refactor\|verify` | `kit feature <id> run --provider <id>` |
| Engine | The `packages/core` TDD machine | The same machine; the orchestrator only coordinates |
| Evidence | Persisted per phase by `runTddPhase` | Same store, written by the same functions inside an isolated git worktree |

Mode 1 lives in `packages/cli/src/application/agent/`:

- `gateway.ts` — the `AgentGateway`: freezes the request and the canonical policy snapshot per
  execution (ADR-0020 §1), persists events idempotently with fail-closed `policyHash` checks,
  enforces duration and tool-call budgets, validates result correlation, and keeps resume tokens
  in memory only.
- `workspace.ts` — a git worktree per run (ADR-0020 §7). It isolates repository changes; it is not
  an OS sandbox.
- `orchestrator.ts` — derives the next pending task and phase from the run state (the authority),
  invokes the provider, and lets `runTddPhase` and `finalizeFeatureRun` decide every transition.
- `execution-store.ts` — execution records under `.ai-kit/state/agent-executions/` and
  orchestration links under `.ai-kit/state/orchestrations/`.
- Core `workflows/journal.ts` and `workflows/next-action.ts` — the host-driven protocol behind
  `kit next` (ADR-0021). Every feature-workflow transition appends a hash-chained event to the
  run's journal; the journal is observability, never authority.
  `packages/testing/src/conformance/tier-c.ts` defines the Tier C golden trace that every host
  must reproduce.

Providers are injected. The shipped CLI registers claude-code
(`packages/cli/src/application/agent/providers/claude-code/`) and gates `run` on its health
check: an unavailable runtime fails with `AGENT_PROVIDER_UNAVAILABLE` (exit 3), never a silent
fallback and never `bypassPermissions` (ADR-0019 §6.5). Host conformance levels are defined in
docs/architecture/HOST_CONFORMANCE.md.
