# Consumer and State Inventory (D0)

- Date: 2026-12-20
- Status: D0 traced (nexum focus); other repos pending.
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

Not traced in this pass; per-repo audit docs remain D0 placeholders. agentic-mods host-adapter boundary and agentic-runtime overlap unverified.
