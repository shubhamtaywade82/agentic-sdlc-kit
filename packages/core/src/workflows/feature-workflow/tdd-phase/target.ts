// packages/core/src/workflows/feature-workflow/tdd-phase/target.ts
//
// Loads what a phase acts on: the run state and its task, and the plan task the run was started from.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../../../planning/parser.js';
import { loadFeatureRunState, ownTask } from '../../tdd-run-store.js';
import { featurePlanDir, unknownTaskRefusal } from '../context.js';
import type { TddPhaseRequest } from '../types.js';
import type { PhaseTarget, PlannedTask } from './shapes.js';

/**
 * #401: a completed task may ask for its final check again. Whether that check is stale is decided once
 * the plan is loaded (reopen.ts), so the request is accepted here and refused there if the check holds.
 */
function isFinalCheckRerun(current: string, requested: string): boolean {
  return current === 'completed' && requested === 'refactor';
}

export async function loadPhaseTarget(opts: TddPhaseRequest): Promise<Result<PhaseTarget>> {
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = ownTask(state, opts.taskId);
  if (!task) return unknownTaskRefusal(opts.featureId, opts.taskId);
  if (task.phase !== opts.phase && !isFinalCheckRerun(task.phase, opts.phase)) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Phase mismatch for ${opts.taskId}: run is in phase '${task.phase}' ` +
          `but '${opts.phase}' was requested`,
      ),
    };
  }
  return { ok: true, value: { state, task } };
}

export async function loadPlannedTask(opts: TddPhaseRequest): Promise<Result<PlannedTask>> {
  const planRes = await loadPlan(featurePlanDir(opts.projectRoot, opts.featureId));
  if (!planRes.ok) return planRes;
  const plan = planRes.value.plan;
  const taskDef = plan.tasks.find((t) => t.id === opts.taskId);
  if (!taskDef) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${opts.taskId}' exists in the run state but not in the plan for ` +
          `${opts.featureId} — the plan and run state have diverged; refusing to verify`,
      ),
    };
  }
  return { ok: true, value: { plan, likelyFiles: taskDef.likelyFiles } };
}
