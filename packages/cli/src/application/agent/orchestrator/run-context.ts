// packages/cli/src/application/agent/orchestrator/run-context.ts
//
// The mutable context one invocation threads through the phase loop, and the
// step outcomes that drive it. `state` is reassigned on every persist: the last
// persisted snapshot is the authority for the next step.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { Errors } from '@agentic-sdlc-kit/contracts';
import { verifyControlPlaneDigests, type FeatureRunState } from '@agentic-sdlc-kit/core';
import { saveOrchestrationState } from './state-store.js';
import type { FeatureOrchestrationOptions, OrchestrationReport, OrchestrationState, OrchestrationStatus, TddPhase } from './types.js';
import type { TaskDefinition, WorktreeContext } from './worktree-context.js';

export interface RunContext {
  readonly opts: FeatureOrchestrationOptions;
  readonly progress: (line: string) => void;
  readonly worktreeRoot: string;
  readonly ctx: WorktreeContext;
  state: OrchestrationState;
}

export type RunTaskState = NonNullable<FeatureRunState['tasks'][string]>;

/** The next phase the run state says is incomplete, with its definitions resolved. */
export interface PendingPhase {
  readonly kind: 'pending';
  readonly taskId: string;
  readonly phase: TddPhase;
  readonly runTask: RunTaskState;
  readonly task: TaskDefinition;
}

/** A terminal outcome of the loop: the run is over for this invocation. */
export type Terminal =
  | { readonly kind: 'complete' }
  | { readonly kind: 'rejected'; readonly message: string }
  | { readonly kind: 'exit'; readonly result: Result<OrchestrationReport> };

export type Step = { readonly kind: 'continue' } | Terminal;

export type LoopEnd = Terminal | { readonly kind: 'aborted' };

export async function persistState(
  run: RunContext,
  status: OrchestrationStatus,
  completed = false,
): Promise<OrchestrationState> {
  const now = new Date().toISOString();
  const next: OrchestrationState = completed
    ? { ...run.state, status, updatedAt: now, completedAt: now }
    : { ...run.state, status, updatedAt: now };
  run.state = next;
  await saveOrchestrationState(run.opts.projectRoot, next);
  return next;
}

/**
 * Refuses continuation when a control-plane file no longer matches the digests
 * captured at run start; persists the rejection. Undefined when the plane is intact.
 */
export async function controlPlaneRefusal(run: RunContext): Promise<Result<never> | undefined> {
  const check = await verifyControlPlaneDigests(
    run.worktreeRoot,
    run.opts.featureId,
    run.state.controlPlaneDigests!,
  );
  if (check.ok) return undefined;
  await persistState(run, 'phase_gate_rejected');
  return check;
}

export function planInvalid(message: string): Result<never> {
  return { ok: false, error: Errors.planInvalid(message) };
}
