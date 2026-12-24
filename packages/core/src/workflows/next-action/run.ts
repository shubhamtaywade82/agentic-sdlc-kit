// packages/core/src/workflows/next-action/run.ts
// Run-state branch of the protocol answer. The plan is the authority for execution order; a run
// whose tasks are all completed either closes out (run.completed) or verifies (feature.verify).

import path from 'node:path';
import {
  Errors,
  type ImplementationPlan,
  type NextAction,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { constitutionLessons } from '../../constitution/lessons.js';
import { loadPlan } from '../../planning/parser.js';
import { findStaleTasks } from '../feature-workflow/gates.js';
import { assessRecovery } from '../../recovery/policy.js';
import { assertSafeIdSegment, loadFeatureRunState, type FeatureRunState, type TaskRunState } from '../tdd-run-store.js';
import { completedAction, taskAction, verifyAction } from './actions.js';
import { journalRecordsPassedFinalize } from './journal-verdict.js';
import { budgetFor, readProfileForBudget } from './profile-budget.js';
import type { ActivePhase, NextActionOptions } from './types.js';

type PlanTask = ImplementationPlan['tasks'][number];

/** Answer for a feature whose run state exists. */
export async function computeRunAction(opts: NextActionOptions): Promise<Result<NextAction>> {
  assertSafeIdSegment(opts.featureId);
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;
  // The plan is the authority for execution order and task-scoped
  // verification commands. A run state without a loadable plan is a
  // divergence — fail closed with the real error.
  const planRes = await loadPlan(path.join(opts.projectRoot, 'docs', 'plans', opts.featureId));
  if (!planRes.ok) return planRes;
  const { plan, analysis } = planRes.value;

  const nextTaskId = analysis.executionOrder.find((id) => {
    const task = state.tasks[id];
    return task === undefined || task.phase !== 'completed';
  });
  if (nextTaskId === undefined) {
    return staleRerunOrRunLevel(opts, state, plan, analysis.executionOrder);
  }
  return taskLevelAction(opts, state, plan, nextTaskId);
}

/**
 * #401: every task is completed, but a completed task whose final check went stale must record that check
 * again before the run can verify. The first such task is the subject of the answer.
 */
async function staleRerunOrRunLevel(
  opts: NextActionOptions,
  state: FeatureRunState,
  plan: ImplementationPlan,
  executionOrder: readonly string[],
): Promise<Result<NextAction>> {
  const stale = await findStaleTasks(opts.projectRoot, plan, state, executionOrder);
  if (!stale.ok) return stale;
  const taskId = stale.value[0];
  if (taskId === undefined) return { ok: true, value: await runLevelAction(opts) };
  const taskDef = plan.tasks.find((t) => t.id === taskId);
  const taskState = state.tasks[taskId];
  if (!taskDef || !taskState) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Stale task '${taskId}' is missing from the plan or the run state for ` +
          `${opts.featureId} — refusing to guess`,
      ),
    };
  }
  return taskActionFor(opts, taskState, taskDef, 'refactor');
}

/** Every task is completed: close out when the journal's last verdict passed, otherwise verify. */
async function runLevelAction(opts: NextActionOptions): Promise<NextAction> {
  const completed = await journalRecordsPassedFinalize(opts.projectRoot, opts.featureId);
  // PORT-4: run-level actions carry the budget too — finalize is the
  // last place economy text matters (an over-budget run should wrap
  // up, not sprawl). No task/phase scope; the run as a whole.
  const budgetProfile = await readProfileForBudget(opts.projectRoot);
  const runBudget = await budgetFor(opts, budgetProfile, null, null);
  return completed
    ? completedAction(opts.featureId, runBudget)
    : verifyAction(opts.featureId, runBudget);
}

/** The next incomplete task is the subject of the answer; its state and plan entry must agree. */
async function taskLevelAction(
  opts: NextActionOptions,
  state: FeatureRunState,
  plan: ImplementationPlan,
  taskId: string,
): Promise<Result<NextAction>> {
  const taskState = state.tasks[taskId];
  // The find above only yields tasks that are not 'completed', so
  // 'completed' is impossible here by construction. Narrow explicitly
  // and fail closed anyway: a completed task at this point means the
  // run state is internally inconsistent, and misreporting its phase
  // would poison the protocol (ADR-0021 §2).
  if (taskState?.phase === 'completed' || taskState === undefined) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${taskId}' was selected as incomplete but its state is ` +
          `'${taskState?.phase ?? 'missing'}' — the run state for ${opts.featureId} is ` +
          `inconsistent; refusing to guess`,
      ),
    };
  }
  const taskDef = plan.tasks.find((t) => t.id === taskId);
  if (!taskDef) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Task '${taskId}' is in the plan's execution order but not in the plan for ` +
          `${opts.featureId} — the plan and run state have diverged; refusing to guess`,
      ),
    };
  }
  return taskActionFor(opts, taskState, taskDef, taskState.phase);
}

/** The task-scoped answer: recovery hint, budget, verification command and advisory lessons. */
async function taskActionFor(
  opts: NextActionOptions,
  taskState: TaskRunState,
  taskDef: PlanTask,
  phase: ActivePhase,
): Promise<Result<NextAction>> {
  const recovery = assessRecovery(taskState);
  const profileForBudget = await readProfileForBudget(opts.projectRoot);
  const budget = await budgetFor(opts, profileForBudget, taskState.records, phase);
  const lessons = await constitutionLessons(opts.projectRoot, taskDef.likelyFiles);
  if (!lessons.ok) return lessons;
  return {
    ok: true,
    value: taskAction({
      featureId: opts.featureId,
      taskId: taskDef.id,
      phase,
      command: commandOf(taskDef),
      lessons: lessons.value,
      recovery,
      budget,
    }),
  };
}

/** The task's own verification command; empty when the plan declares none. */
function commandOf(taskDef: PlanTask): string[] {
  return taskDef.verification && taskDef.verification.command.length > 0
    ? [...taskDef.verification.command]
    : [];
}
