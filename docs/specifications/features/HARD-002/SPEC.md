# HARD-002: Immediate Gateway Cancellation Abort and Late-Settlement Guard

## Overview

Fix the AgentGateway cancellation race (`P0-04`) so `cancel(executionId)` aborts the in-flight execution controller synchronously before awaiting storage or provider RPCs, and prevents late provider completion results from overwriting a cancelled terminal state.

## Problem

1. `AgentGateway.cancel()` awaits `loadExecution()` and then `cancelStored()` awaits `provider.cancel()` before invoking `this.inFlight.get(executionId)?.abort()`. A slow store or provider delays the local kill-switch abort.
2. In `awaitSettlement()`, if an execution was aborted by cancellation (rather than `durationBreached`) and the provider returns `{ status: 'completed' }` before `drainMs` expires, `finalize()` records `'completed'` instead of `'cancelled'`, and `finalize()` can overwrite an already-persisted `'cancelled'` state.

## Scope

### In Scope
- Trigger `this.inFlight.get(executionId)?.abort()` synchronously at the start of `AgentGateway.cancel()` (and before `await provider.cancel()` in `cancelStored()`) in `packages/cli/src/application/agent/gateway.ts`.
- Preserve `'cancelled'` in `awaitSettlement()` when `controller.signal.aborted && !durationBreached`, recording `providerReportedStatus` verbatim instead of flipping to `'completed'`.
- Prevent `finalize()` from overwriting an already-persisted terminal execution record (`isTerminal(stored.status)`).
- Add regression tests in `packages/cli/src/application/agent/gateway.test.ts` with delayed `provider.cancel()` and late `'completed'` provider settlements.

### Out of Scope
- Execution store format changes (`execution-store.ts` missing vs corrupt handling belongs to Phase 1).
- Provider-specific OS signal changes inside `ClaudeCodeProvider`.

## Actors

- HostSupervisor: invokes `gateway.cancel(id)` expecting immediate abort signal propagation
- AgentGateway: enforces local abort and terminal state monotonicity

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Gateway cancellation & settlement | extend | `packages/cli/src/application/agent/gateway.ts:268-314,338-556` |
| Scripted gateway test harness | extend | `packages/cli/src/application/agent/gateway.test.ts:65-137,516-606` |

## Functional Requirements

- FR-001: Invoke `inFlight.get(executionId)?.abort()` synchronously inside `AgentGateway.cancel()` before any `await`.
- FR-002: Never transition an aborted (`controller.signal.aborted && !durationBreached`) or already-terminal stored execution back to `'completed'`; keep status `'cancelled'` and preserve any late `providerReportedStatus`.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.
- NFR-002: Existing gateway cancellation tests continue passing without timing flakiness.

## Acceptance Criteria

- ACC-001: When `provider.cancel()` is blocked behind an unresolved promise, calling `gateway.cancel(executionId)` aborts the provider `AbortSignal` synchronously before `provider.cancel()` resolves, and a late `{ status: 'completed' }` result from the provider still ends as `'cancelled'`.

## Edge Cases

- Cancelling an unknown `executionId` still returns `CONTRACT_INVALID` without side effects.
- Calling `cancel(executionId)` twice remains idempotent.

## Dependencies

- Existing `AgentGateway` and `ScriptedProvider` test helpers.

## Risks

- RISK-001 (low): Tightens abort ordering strictly without changing external contracts.

## Open Questions

- Q-001: None (directly addresses `P0-04` from senior engineering review).
