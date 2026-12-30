// packages/cli/src/application/agent/orchestrator.ts
//
// Feature orchestrator — Mode 1 (kit-orchestrated) execution, PR3
// (ADR-0019 §1, §4, §5).
//
// The orchestrator is a COORDINATOR, not an engine: it drives the
// EXISTING deterministic workflow APIs from @agentic-sdlc-kit/core —
// startFeatureRun, runTddPhase, finalizeFeatureRun, getFeatureRunState —
// against an isolated git worktree, invoking a configured agent provider
// between phases and letting Kit's independent evidence gates decide
// every transition (ADR-0018: a provider `completed` result is never
// sufficient). No workflow logic is duplicated here; the same state
// machine serves Mode 1 and Mode 2.
//
// Per-run durable state (ADR-0019 §5 "persist execution and workflow
// identities") lives at .ai-kit/state/orchestrations/<featureId>.json in
// the MAIN project root and links the feature run, the workspace
// identity, and every agent execution id. The TDD evidence itself lives
// in the WORKTREE (.ai-kit/state/feature-runs/), exactly where Mode 2
// writes it.
//
// Resumability: the worktree and the feature run state inside it persist
// across invocations. Re-running `kit feature <id> run` after a
// cancellation or crash resumes from the first incomplete task/phase —
// derived from the run state, which is the authority, not from a cached
// pointer. A claim the gate rejects is retried within the same invocation only
// while the recovery policy offers feedback and the run budget lasts
// (ADR-0065); otherwise the invocation ends for a person to look.
//
// Cancellation: pass an AbortSignal (the CLI wires SIGINT). In-flight
// executions are cancelled through the gateway; the orchestration state
// records `cancelled` and the next invocation resumes.
//
// Module layout (`agent/orchestrator/`): types, state-store, policy,
// worktree-context, instructions, open, prepare, report, run-context,
// execution, evidence, phase-step, finalize, run. This file is the stable
// entry point and re-exports the public surface unchanged.

export type {
  FeatureOrchestrationOptions,
  OrchestrationExecutionLink,
  OrchestrationReport,
  OrchestrationState,
  OrchestrationStatus,
  OrchestrationTaskSummary,
  TddPhase,
} from './orchestrator/types.js';
export { deriveRunId } from './orchestrator/state-store.js';
export { runFeatureOrchestration } from './orchestrator/run.js';
