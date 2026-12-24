# Consumer and State Inventory (D0)

- Date: 2026-12-20
- Status: D0 traced (nexum focus). agentic-mods, agentic-runtime and agent-memory-kit were inspected at file level on 2026-12-22 (sections at the end; file level, per gate D0-2026-12-23; branch traces not counted). Per gate D0-2026-12-23, only nexum is traced for consumers and state. Other repos pending.
- Scope: Read-only trace of nexum `src/domains/agentic-sdlc-kit/adapter.ts` and `src/tools/sdlc-tools.ts` consumers, plus state writes/checkpoints/retry/recovery paths.

## Nexum adapter/sdlc-tools consumers (source-linked)

`src/domains/agentic-sdlc-kit/adapter.ts` — `SdlcKitAdapter` (typed, deny-by-default client to Kit CLI; stateless; all workflow state lives in Kit).

Direct source consumers:
- `src/cli/mission-cli.ts` — imports `SdlcKitAdapter`, `SdlcKitCommand`; bridges adapter onto mission-plane `KitPort` via `kitPortFor()`; instantiates `new SdlcKitAdapter({ cwd })` only for `--kit feature:<ID>`/`fix:<ID>` bound runs; surfaces unavailable Kit as `external-unavailable` (SPEC §10.5). Composition root (may import both planes).
- `src/orchestration/mission/verification.ts` — structural twin `KitPort`/`KitOutcome` (no direct import; layering forbids domains import); mirror-sync tested for assignability. Consumes adapter only through injected port.

`sdlc-tools.ts` (`executeKitCommand`, `resolveKitCliPath`, five `sdlc_*` tools) consumers:
- `src/domains/agentic-sdlc-kit/adapter.ts` — default runner wraps `executeKitCommand`; CLI resolution via `resolveKitCliPath` (shared path, R-06).
- `src/tools/packs/sdlc-pack.ts` — imports from `../sdlc-tools.js`.
- `src/evolution/mutation/verification-profile.ts` — imports `resolveKitCliPath`.
- Tests: `tests/multiagent/kit-adapter.test.ts`, `tests/multiagent/kit-verification.test.ts`, `tests/tools/sdlc-tools.test.ts`.

Deny-by-default: adapter accepts only `SdlcKitCommand` union; IDs regex-validated before spawn; `kit host install*`, `kit install`, `kit new`, `kit evolve`, `kit memory` writes, package mutations refused. Timeout: adapter retries a timed-out invocation once, then `timeout` failure + `kit-timeout` blocker. Fail-closed JSON parse (`parse` failure preserves raw output; never guesses phase). `next` requires `requiredAction`.

## State writes / checkpoints / retry / recovery paths (nexum)

Durable state ownership (see `src/runtime/persistence/state-model.ts` `PERSISTENCE_OWNERSHIP`):
- Run: `ExecutionEventStore` (`.nexum/runs/<runId>.events.jsonl`, append-only).
- Session: `SessionStore` (`.nexum/sessions/`).
- Checkpoint: `CheckpointStore` (`.nexum/checkpoints/<runId>.json`) — atomic tmp+rename write (`src/runtime/checkpoint.ts`).
- Approval/ToolInvocation/ModelCall/PolicyDecision/Delegation/Idempotency: run events / `IdempotencyManager`.

Mission lifecycle (`src/orchestration/mission/mission-lifecycle.ts`):
- `MissionCheckpointStore` at `.nexum/missions/<missionId>/checkpoint.json`; `save()` schema-validated; atomic rename; terminal states immutable (I7).
- `MissionLifecycle.fromCheckpoint` / resume semantics; in-flight delegations captured; resume resets to `observing` and tracks orphaned delegations.
- Every transition emits `mission.phase` event and persists checkpoint.

Retry/recovery:
- Adapter: timed-out `runOnce` retried once (bounded); then `timeout` failure + blocker.
- Subagents: `createRetryingHandle` retry runner (`src/subagents/index.ts`).
- Evolution runtimes: exponential backoff `3000 * 2^attempt` (`kernel-agent-runtime.ts`, `nexum-agent-runtime.ts`).
- Commander: `retry` action with `{ taskId, attempt }` (`src/agents/commander/contracts.ts`).
- Degraded health overlay (TrackerHealth) forces Commander action; does not change lifecycle state.
- Journal gate: `kit-journal-verified` required for `mission.completed`; T8 journal-tamper indication triggers abort + human escalation (`verification.ts`).

State machine recovery targets: `src/evolution/state-machine.ts` documents recovery paths; evolution targets classify `retry_failure` / `checkpoint_failure`.

## Other repos

Not traced in this pass. agentic-mods host-adapter boundary and agentic-runtime overlap unverified. agentic-mods, agentic-runtime and agent-memory-kit have file-level sections below (file level, per gate D0-2026-12-23; branch traces not counted).

## agentic-mods (host adapter)

_Evidence: file level, per gate D0-2026-12-23; branch traces not counted. Inspected 2026-12-22 on the unmerged branch `docs/universal-engineering-orchestration` (commits `509a1e9` and `936f578`), at `agentic-mods` commit `6baccf3`. The header of `audits/agentic-mods.md` records `10fb352`, and these files differ between the two commits. Conductor line numbers were re-checked on 2026-12-24: unmarked lines are at `6baccf3`, and lines marked `10fb352` are at the header commit. Read-only grep on 2026-12-24: at `10fb352`, `workflow-conductor/src/register.tsx` has no `loadRun` or `saveRun`, and its only `'run'` literal is the `run` subcommand at L180 (`loadKitRun` is present), so the `loadRun` citation below has no match at the header revision._

- Entry points: mod `register.tsx` files (thin adapters to Claude Code's event API). `packages/core/src` holds pure logic; `mods/*/src/register.tsx` holds host wiring.
- State writers:
  - `$.store` keys, in the two conductors: `phase` and `exception` (tdd-conductor); `governed` (tdd-conductor, `10fb352` only; absent at `6baccf3`); `kitRun` (workflow-conductor); `run` (workflow-conductor, `6baccf3` only; absent at `10fb352`). `conductor` (workflow-conductor) and `gate` (tdd-conductor) are UI atoms, not store keys. `context` is a kit-bridge UI atom and is never written to `$.store`.
  - Files under `.agentic-mods/`: `tdd.json` (config, read), `tdd-exceptions.log` (append), `tasks/<task>/*.md` (artifacts), `plan.json`, `contract.json`, `behavior/*.json`, `architecture-baseline.json` (architecture-guard writes `config.baselineFile`, default at `packages/core/src/config.ts:88`), `release/checklist.md` (release-conductor; reads `release.json`), `findings.json` (review-tracker), `audit/command-guard.jsonl` (command-guard), `audit/firewall.jsonl` (mod-firewall), `incidents/<id>.jsonl` and `incidents/<id>-postmortem.md` (incident-timeline), `ledger.json` (learning-ledger).
- State readers: mirror of writers; `loadRun` at `workflow-conductor/src/register.tsx:253` (6baccf3 only; absent at `10fb352`), `loadKitRun` at `:357`.
- Consumers: Claude Code plugin marketplace (53 entries). No npm/runtime consumers inside the repo. The Kit is invoked as an external CLI via `$.process.run` (workflow-conductor shells out to `kit`, `kit next`, `kit feature start`, etc.).
- Retry/recovery: no explicit recovery logic. State persists in `$.store` and `$.fs`. On session start, commands re-register. Store lifetime across process restarts is unverified.
- Approval interaction: at `6baccf3`, `workflow-conductor` uses `$.ui.ask` (L605) for deferral approval (not present at `10fb352`); `command-guard` uses `$.ui.ask` (`src/register.tsx:102`, both commits) for command confirmation. `evidence-gate` gates git actions by running checks. `tdd-conductor` guards production `Edit`/`Write`/`NotebookEdit` calls by TDD phase.
- Disconnect/reconnect: no explicit reconnect logic found. Mods rely on persistent `$.store`/`$.fs` and re-register commands on `session.start` (e.g. tdd L84, workflow L495). Store lifetime across process restarts is unverified.

## agentic-mods: candidate lead is terminology only

_Evidence: file level, per gate D0-2026-12-23; branch traces not counted. Inspected 2026-12-22 on the unmerged branch (commit `509a1e9`). The branch heading said "confirmed"; it is changed here to match main's "unverified" status and gate D0-2026-12-23._

- "Host adapter" is terminology in `packages/core/src/trace.ts:52` and `verification.ts:15`, not a component.
- No single `HostAdapter` symbol exists. The actual code is thin per-mod adapters to Claude Code's event API.
- No source file imports `@agentic-sdlc-kit/*` at `6baccf3`; at header commit `10fb352`, `packages/core/src/kit-tdd.ts:10,18` imports `@agentic-sdlc-kit/core/tdd-gate` and `packages/core/package.json:13-14` declares the Kit packages. Over the `$.process.run` channel, the Kit is an external CLI.
- TDD phase lives in the host store (`$.store`), not in the Kit journal.
- Only two of the Kit's seven workflows are reachable from Mods (count as recorded on the branch; not re-checked).

## agentic-runtime (agent runtime, TypeScript)

_Evidence: file level, per gate D0-2026-12-23; branch traces not counted. Inspected 2026-12-22 on the unmerged branch (commit `936f578`), at commit `34f1e68`. Line numbers were re-checked on 2026-12-24 at `34f1e68` and corrected in `audits/agentic-runtime.md`._

- Entry points: library exports from `src/index.ts`. No application entry point.
- State writes: none to disk. All state is in-memory (`ContextManager.lane`, `criticalQueue`/`normalQueue`, `manifests`/`byId` maps, `trustMap()`).
- State readers: in-memory reads only; external consumers read via public API.
- Consumers (as recorded on the branch; not re-checked): `agentic-tui` (MCP), `crypto-trading/crypto-agent` and `trading-agent-ts` (loop, hands, memory, core), `ai-agents/local-agent-stack` (node-worker), `quant-libraries/market-intelligence` (research-agent). Consumer paths in other repositories were not re-checked.
- Retry/recovery: none found in source (unverified).
- Relationship to nexum: no dependency either direction. Both are agent runtimes with overlap (ReAct loop, MCP, tools) but different scope (nexum is a full app; agentic-runtime is a library).
- Relationship to Kit: no `@agentic-sdlc-kit/*` imports and no Kit CLI invocations. `.ai-kit/project.yml` exists (kit metadata only).
- UEO/work-intake: none.

## agent-memory-kit (memory provider)

_Evidence: file level, per gate D0-2026-12-23; branch traces not counted. Inspected 2026-12-22 on the unmerged branch (commit `936f578`). The branch does not record the repository revision; main's `audits/agent-memory-kit.md` records `a62b562`._

- Entry points: CLI (`src/cli.ts`), MCP server (`src/mcp/server.ts`), Claude Code hook adapter (`src/adapters/claude-code-hook.ts`), public API barrel (`src/index.ts`).
- State writers: SQLite DB at `~/.local/share/agent-memory-kit/projects/<projectId>.db` (sessions, observations, FTS5, quarantine, session_summary_history). Identity JSON stores (`bindings.ts`, `marker.ts`, `migration-ledger.ts`, `migrate-apply.ts`). File modes (`file-modes.ts`). Integration writers (`write-plan.ts`, `install.ts`).
- State readers: `MemoryRepository` interface (`src/storage/memory-repository.ts`), identity readers, config readers, integration readers.
- Consumers: no external consumers found in the workspace (unverified; search returned only internal consumers and `examples/nexum-adapter.ts`).
- Retry/recovery: compressor fallback (`RuleBasedCompressor`), embedding failure (keyword search remains), transactional migrations with rollback, identity migration apply/rollback with transactions, project lock prevents concurrent migration. No explicit retry loops found (unverified).
- Relationship to Kit: the only source import is type-only (`import type`, `src/adapters/memory-port.ts:12-17` at `a62b562`, checked 2026-12-24) of `MemoryPort` and types from `@agentic-sdlc-kit/contracts`, which `package.json:66` lists under `dependencies`. The branch recorded no revision. Against `audits/agent-memory-kit.md`, which records the MemoryPort contract as not integrated (TK-16 to TK-18), the conflict is between runtime integration and a type-only import, and it is unresolved. Kit importing agent-memory-kit: not found in workspace (unverified).
- Relationship to Nexum: no direct import found; only `examples/nexum-adapter.ts` (unverified whether Nexum consumes it).
- UEO/work-intake: none. This is a memory engine, not UEO.
