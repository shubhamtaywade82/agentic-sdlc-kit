// packages/core/src/workflows/feature-workflow/stale-tasks.ts
//
// #401: the completed tasks whose final check no longer matches the current files. `kit feature status`
// reports them, so a run does not read as finished while a check it depends on is stale.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../../planning/parser.js';
import { loadFeatureRunState } from '../tdd-run-store.js';
import { featurePlanDir } from './context.js';
import { findStaleTasks } from './gates.js';

export async function staleCompletedTaskIds(
  projectRoot: string,
  featureId: string,
): Promise<Result<readonly string[]>> {
  const stateRes = await loadFeatureRunState(projectRoot, featureId);
  if (!stateRes.ok) return stateRes;
  const planRes = await loadPlan(featurePlanDir(projectRoot, featureId));
  if (!planRes.ok) return planRes;
  const { plan, analysis } = planRes.value;
  const state = stateRes.value;
  const completed = analysis.executionOrder.filter((id) => state.tasks[id]?.phase === 'completed');
  return findStaleTasks(projectRoot, plan, state, completed);
}
