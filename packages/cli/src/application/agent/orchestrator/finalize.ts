// packages/cli/src/application/agent/orchestrator/finalize.ts
//
// Finalize, once every task is complete: re-verify the control plane, then run
// the core finalize (whole-profile verification). Only a passing verification
// completes the orchestration.

import type { Result, VerificationReport } from '@agentic-sdlc-kit/contracts';
import { finalizeFeatureRun, getFeatureRunState } from '@agentic-sdlc-kit/core';
import { buildReport } from './report.js';
import { controlPlaneRefusal, persistState, type RunContext } from './run-context.js';
import type { OrchestrationReport, OrchestrationStatus } from './types.js';

async function settle(
  run: RunContext,
  finalized: { readonly status: string; readonly verification: VerificationReport | undefined },
): Promise<Result<OrchestrationReport>> {
  const { opts, worktreeRoot } = run;
  const completed = finalized.status === 'passed';
  const finalStatus: OrchestrationStatus = completed ? 'completed' : 'verification_failed';
  await persistState(run, finalStatus, finalStatus === 'completed');
  run.progress(
    completed
      ? `Feature ${opts.featureId} completed — evidence and diff in ${worktreeRoot}`
      : `Feature ${opts.featureId} verification FAILED — see the report`,
  );
  return buildReport({
    state: run.state,
    worktreeRoot,
    runState: await getFeatureRunState(worktreeRoot, opts.featureId),
    verification: finalized.verification,
    message: completed
      ? `Feature ${opts.featureId} completed via Mode 1 (provider: ${run.state.providerId}).`
      : `Feature ${opts.featureId} failed final verification.`,
  });
}

export async function finalizeRun(run: RunContext): Promise<Result<OrchestrationReport>> {
  const refusal = await controlPlaneRefusal(run);
  if (refusal) return refusal;
  run.progress('All tasks complete — running final verification');
  const finalizeRes = await finalizeFeatureRun({
    featureId: run.opts.featureId,
    projectRoot: run.worktreeRoot,
    actor: { kind: 'kit' },
  });
  if (!finalizeRes.ok) {
    await persistState(run, 'failed');
    return { ok: false, error: finalizeRes.error };
  }
  return settle(run, finalizeRes.value);
}
