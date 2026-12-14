// packages/cli/src/application/agent/orchestrator/run.ts
//
// The Mode 1 entry point. Coordinates the provider check, the resume-aware
// orchestration state, the worktree run state, the phase loop, and the
// conclusion of the invocation. Holds no workflow logic of its own.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { getFeatureRunState, validateFeatureId } from '@agentic-sdlc-kit/core';
import { finalizeRun } from './finalize.js';
import { openOrchestrationState } from './open.js';
import { runPhaseLoop } from './phase-step.js';
import { ensureRunReady } from './prepare.js';
import { buildReport } from './report.js';
import { persistState, type LoopEnd, type RunContext } from './run-context.js';
import { deriveRunId, loadOrchestrationState } from './state-store.js';
import type {
  FeatureOrchestrationOptions,
  OrchestrationReport,
  OrchestrationState,
} from './types.js';
import { loadWorktreeContext } from './worktree-context.js';

function providerNotConfigured(opts: FeatureOrchestrationOptions): Result<never> {
  return {
    ok: false,
    error: Errors.agentProviderNotConfigured(
      `No agent provider '${opts.providerId}' is configured ` +
        `(registered: ${opts.gateway.listProviders().join(', ') || 'none'}). ` +
        `kit feature ${opts.featureId} run requires a provider; it will not fall back to ` +
        `pretending a manual workflow completed.`,
    ),
  };
}

function alreadyCompleted(featureId: string, existing: OrchestrationState): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `Orchestration for ${featureId} is already completed (run ${existing.runId}). ` +
        `The evidence lives in the worktree at ${existing.workspace.rootPath} — inspect it ` +
        `there or run the Mode 2 audit inside the worktree; re-running would discard nothing ` +
        `but is unnecessary.`,
    ),
  };
}

/** Maps the loop's end onto the invocation's report. */
async function concludeRun(run: RunContext, end: LoopEnd): Promise<Result<OrchestrationReport>> {
  const { opts, worktreeRoot } = run;
  if (end.kind === 'exit') return end.result;
  if (end.kind === 'aborted') {
    await persistState(run, 'cancelled');
    return buildReport({
      state: run.state,
      worktreeRoot,
      runState: await getFeatureRunState(worktreeRoot, opts.featureId),
      verification: undefined,
      message: 'Cancelled before the run completed — re-run to resume from the first incomplete phase.',
    });
  }
  // An empty rejection message is falsy in the original loop, so it never
  // reported a rejection and fell through to finalize. Preserved as-is.
  if (end.kind === 'rejected' && end.message) {
    return buildReport({
      state: run.state,
      worktreeRoot,
      runState: await getFeatureRunState(worktreeRoot, opts.featureId),
      verification: undefined,
      message: `Agent claimed completion but Kit's evidence gate rejected it: ${end.message}`,
    });
  }
  return finalizeRun(run);
}

export async function runFeatureOrchestration(
  opts: FeatureOrchestrationOptions,
): Promise<Result<OrchestrationReport>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  const progress = (line: string): void => opts.onProgress?.(line);

  // Provider must be configured before anything durable happens.
  if (!opts.gateway.hasProvider(opts.providerId)) return providerNotConfigured(opts);

  const runId = deriveRunId(opts.featureId);
  const existing = await loadOrchestrationState(opts.projectRoot, opts.featureId);
  if (existing && existing.status === 'completed') return alreadyCompleted(opts.featureId, existing);

  const opened = await openOrchestrationState({
    projectRoot: opts.projectRoot,
    featureId: opts.featureId,
    providerId: opts.providerId,
    runId,
    existing,
    progress,
  });
  if (!opened.ok) return opened;
  const worktreeRoot = opened.value.workspace.rootPath;

  const ready = await ensureRunReady(opts.projectRoot, opts.featureId, opened.value, worktreeRoot);
  if (!ready.ok) return ready;

  const ctxRes = await loadWorktreeContext(worktreeRoot, opts.featureId);
  if (!ctxRes.ok) return ctxRes;

  const run: RunContext = { opts, progress, worktreeRoot, ctx: ctxRes.value, state: opened.value };
  return concludeRun(run, await runPhaseLoop(run));
}
