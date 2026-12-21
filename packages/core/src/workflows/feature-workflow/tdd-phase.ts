// packages/core/src/workflows/feature-workflow/tdd-phase.ts
//
// Red / Green / Refactor phase driver (ADR-0018). Runs the task's own verification command, binds
// the verdict to the tree state, and advances the TDD state machine only when the phase invariant
// holds. A failed attempt is persisted and journaled either way.
//
// The pieces live under ./tdd-phase/: target loading, task attempts, task-scoped phases, and the
// full-profile phase.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { checkLockAndPins } from './gates.js';
import type { FeatureRunState } from '../tdd-run-store.js';
import type { TddPhaseRequest } from './types.js';
import { loadPhaseTarget, loadPlannedTask } from './tdd-phase/target.js';
import { loadVerifiableTask } from './tdd-phase/task-attempt.js';
import { executePhase } from './tdd-phase/task-phase.js';
import { isFullProfilePhase, runFullProfilePhase } from './tdd-phase/full-profile.js';
import { reopenIfStale } from './tdd-phase/reopen.js';

export async function runTddPhase(opts: TddPhaseRequest): Promise<Result<FeatureRunState>> {
  const target = await loadPhaseTarget(opts);
  if (!target.ok) return target;

  const planned = await loadPlannedTask(opts);
  if (!planned.ok) return planned;
  // Criteria lock (PORT-1, ADR-0033) then control pins (B-01): evidence may only be recorded against
  // the criteria locked at start and the plan, spec and profile the run pinned — baseline included.
  const refusal = await checkLockAndPins(opts.projectRoot, opts.featureId, planned.value.plan);
  if (refusal) return refusal;
  const reopened = await reopenIfStale(opts, target.value, planned.value.plan);
  if (!reopened.ok) return reopened;

  if (isFullProfilePhase(opts.phase, planned.value.plan)) {
    return runFullProfilePhase(opts, target.value, planned.value);
  }

  const verifiable = await loadVerifiableTask(opts);
  if (!verifiable.ok) return verifiable;
  return executePhase(opts, target.value, verifiable.value);
}
