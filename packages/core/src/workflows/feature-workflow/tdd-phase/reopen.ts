// packages/core/src/workflows/feature-workflow/tdd-phase/reopen.ts
//
// #401: a completed task whose final check no longer matches the current files is reopened at refactor,
// so that check can be recorded again. The task's completed chain stays as evidence; only the final check
// is recorded anew.

import { Errors, type ImplementationPlan, type Result } from '@agentic-sdlc-kit/contracts';
import { findStaleTasks } from '../gates.js';
import type { TddPhaseRequest } from '../types.js';
import type { PhaseTarget } from './shapes.js';

/**
 * A completed task may ask for its final check again only when that check is stale. Returns true when
 * the task was reopened, false when it is not completed (the ordinary phase path), and refuses a
 * completed task whose check still matches the tree.
 */
export async function reopenIfStale(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  plan: ImplementationPlan,
): Promise<Result<boolean>> {
  if (target.task.phase !== 'completed') return { ok: true, value: false };
  const stale = await findStaleTasks(opts.projectRoot, plan, target.state, [opts.taskId]);
  if (!stale.ok) return stale;
  if (stale.value.length === 0) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `${opts.taskId} is complete and its final check still matches the current files; ` +
          `nothing to re-run`,
      ),
    };
  }
  target.task.phase = 'refactor';
  return { ok: true, value: true };
}
