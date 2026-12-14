// packages/cli/src/application/agent/orchestrator/prepare.ts
//
// Ensures the feature run exists inside the worktree (the same store Mode 2
// uses) and that the control-plane digests are captured. startFeatureRun
// validates the spec, plan and profile there.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { captureControlPlaneDigests, getFeatureRunState, startFeatureRun } from '@agentic-sdlc-kit/core';
import { saveOrchestrationState } from './state-store.js';
import type { OrchestrationState } from './types.js';

export async function ensureRunReady(
  projectRoot: string,
  featureId: string,
  state: OrchestrationState,
  worktreeRoot: string,
): Promise<Result<true>> {
  const runStateRes = await getFeatureRunState(worktreeRoot, featureId);
  if (!runStateRes.ok) {
    const startRes = await startFeatureRun({
      featureId,
      projectRoot: worktreeRoot,
      // Mode 1 is kit-orchestrated: the journal records the kit (driving
      // the provider) as the actor, not a human (ADR-0021 §3).
      actor: { kind: 'kit' },
    });
    if (!startRes.ok) return startRes;
    delete state.controlPlaneDigests;
  }
  if (!state.controlPlaneDigests) {
    const digestsRes = await captureControlPlaneDigests(worktreeRoot, featureId);
    if (!digestsRes.ok) return digestsRes;
    state.controlPlaneDigests = digestsRes.value;
    await saveOrchestrationState(projectRoot, state);
  }
  return { ok: true, value: true };
}
