// packages/core/src/work/recovery-checkpoint.ts
//
// Universal work orchestration — cross-workstream recovery (D5-REC-01).

import type {
  ComponentCheckpoint,
  RecoveryEntry,
  RecoveryPlan,
} from '@agentic-sdlc-kit/contracts';
import { recoveryPlanSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface ReconcileInput {
  readonly checkpoint: ComponentCheckpoint;
  readonly currentHeadSha: string;
  readonly currentTreeFingerprint: string;
}

export interface ReconcileResult {
  readonly recoverable: boolean;
  readonly stale: boolean;
  readonly reason: string;
}

/**
 * Reconcile a checkpoint against actual repository state.
 * - Completed effects are never repeated blindly.
 * - Uncertain external effects block retry.
 * - Stale revision blocks resume.
 */
export function reconcileComponentCheckpoint(input: ReconcileInput): ReconcileResult {
  const cp = input.checkpoint;
  if (cp.uncertainExternalEffects) {
    return { recoverable: false, stale: false, reason: `Component ${cp.componentId} has uncertain external effects; retry blocked` };
  }
  if (cp.revision.commitSha !== input.currentHeadSha) {
    return { recoverable: false, stale: true, reason: `Component ${cp.componentId} checkpoint is stale (HEAD changed)` };
  }
  if (cp.revision.treeFingerprint !== input.currentTreeFingerprint) {
    return { recoverable: false, stale: true, reason: `Component ${cp.componentId} checkpoint is stale (tree changed)` };
  }
  if (cp.status === 'completed') {
    return { recoverable: true, stale: false, reason: `Component ${cp.componentId} already completed; skip` };
  }
  if (cp.status === 'failed') {
    return { recoverable: true, stale: false, reason: `Component ${cp.componentId} failed; resume remaining work` };
  }
  return { recoverable: true, stale: false, reason: `Component ${cp.componentId} in progress; resume` };
}

export interface BuildRecoveryPlanInput {
  readonly checkpoints: readonly ComponentCheckpoint[];
  readonly currentStates: ReadonlyMap<string, { headSha: string; treeFingerprint: string }>;
  readonly newConsumerDiscovered?: boolean;
}

export function buildRecoveryPlan(input: BuildRecoveryPlanInput): Result<RecoveryPlan> {
  const entries: RecoveryEntry[] = [];
  const limitations: string[] = [];

  for (const cp of input.checkpoints) {
    const state = input.currentStates.get(cp.componentId);
    if (!state) {
      entries.push({ componentId: cp.componentId, decision: 'block', reason: `No current state for ${cp.componentId}` });
      limitations.push(`Component ${cp.componentId} has no current state; blocked`);
      continue;
    }
    const rec = reconcileComponentCheckpoint({ checkpoint: cp, currentHeadSha: state.headSha, currentTreeFingerprint: state.treeFingerprint });
    if (!rec.recoverable) {
      if (rec.stale) {
        entries.push({ componentId: cp.componentId, decision: 'block', reason: rec.reason });
      } else {
        entries.push({ componentId: cp.componentId, decision: 'block', reason: rec.reason });
      }
      limitations.push(rec.reason);
      continue;
    }
    if (cp.status === 'completed') {
      entries.push({ componentId: cp.componentId, decision: 'skip', reason: rec.reason });
    } else {
      entries.push({ componentId: cp.componentId, decision: 'resume', reason: rec.reason });
    }
  }

  const replanRequired = input.newConsumerDiscovered === true;

  const candidate: RecoveryPlan = {
    schemaVersion: 1,
    entries,
    replanRequired,
    limitations,
  };

  const parsed = recoveryPlanSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`recovery plan invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
