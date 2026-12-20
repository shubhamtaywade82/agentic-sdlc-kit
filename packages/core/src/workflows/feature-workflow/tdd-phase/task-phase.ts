// packages/core/src/workflows/feature-workflow/tdd-phase/task-phase.ts
//
// Drives one task-scoped phase: attempt, bind, classify, then either reject (Red only) or advance and
// persist. A failed attempt is persisted and journaled either way.

import { TddSession } from '../../../tdd/cycle.js';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { journal } from '../context.js';
import { saveFeatureRunState, type FeatureRunState } from '../../tdd-run-store.js';
import type { TddPhaseRequest } from '../types.js';
import { bindAttempt, runAttempt } from './task-attempt.js';
import type { AdvanceOutcome, PhaseAttempt, PhaseRun, PhaseTarget, VerifiableTask } from './shapes.js';

/**
 * Red classification gate (ADR-0018 P1): a failed command establishes Red ONLY when the failure is a
 * real assertion failure of the targeted test. Compilation, dependency, discovery, environment,
 * timeout and unclassified failures are recorded as rejected attempts — real, auditable evidence —
 * but do NOT advance the phase. Prefer a false-negative Red over a false-positive Red.
 */
function isRejectedRed(phase: TddPhaseRequest['phase'], attempt: PhaseAttempt): boolean {
  return phase === 'red' && attempt.status === 'failed' && attempt.result.classification !== 'assertion';
}

/** The refusal for a red attempt the classification gate rejected. */
function redRejectedRefusal(attempt: PhaseAttempt, taskId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Red phase evidence rejected for ${taskId}: the targeted verification ` +
        `failed with classification '${attempt.result.classification}' (${attempt.result.reason}). ` +
        `Only an assertion failure establishes Red — fix the underlying problem ` +
        `(compile error, missing dependency, missing test, environment, or timeout) ` +
        `and run red again.`,
    ),
  };
}

async function rejectRedAttempt(run: PhaseRun): Promise<Result<never>> {
  const { request, state, task, session, attempt, binding } = run;
  session.recordRejected({
    status: attempt.status,
    evidence: attempt.evidence,
    verification: attempt.verification,
    binding,
  });
  task.phase = session.getCurrentPhase();
  task.records = [...session.getHistory()];
  state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(request.projectRoot, state);
  await journal(request.projectRoot, {
    featureId: request.featureId,
    taskId: request.taskId,
    kind: 'phase.rejected',
    actor: request.actor ?? { kind: 'human' },
    payload: {
      phase: 'red',
      classification: attempt.result.classification,
      reason: attempt.result.reason,
      evidence: attempt.evidence,
      evidenceId: attempt.evidenceId,
      headSha: binding.headSha,
      diffFingerprint: binding.diffFingerprint,
    },
  });
  return redRejectedRefusal(attempt, request.taskId);
}

/**
 * Persists the attempt either way: a failed phase attempt (e.g. Green before the implementation
 * actually works) is real, auditable evidence.
 */
async function persistAdvance(run: PhaseRun, advanced: AdvanceOutcome): Promise<Result<FeatureRunState>> {
  const { request, state, task, session, attempt, binding } = run;
  task.phase = session.getCurrentPhase();
  task.records = [...session.getHistory()];
  state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(request.projectRoot, state);
  await journal(request.projectRoot, {
    featureId: request.featureId,
    taskId: request.taskId,
    kind: advanced.ok ? 'phase.recorded' : 'phase.failed',
    actor: request.actor ?? { kind: 'human' },
    payload: {
      phase: request.phase,
      status: attempt.status,
      classification: attempt.result.classification,
      advancedTo: advanced.ok ? session.getCurrentPhase() : null,
      evidence: attempt.evidence,
      evidenceId: attempt.evidenceId,
      headSha: binding.headSha,
      diffFingerprint: binding.diffFingerprint,
    },
  });
  if (!advanced.ok) return { ok: false, error: advanced.error };
  return { ok: true, value: state };
}

/** A bound attempt is either rejected (Red only, persisted as evidence) or advances the phase. */
async function classifyAndPersist(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  attempt: PhaseAttempt,
  binding: PhaseRun['binding'],
): Promise<Result<FeatureRunState>> {
  const run: PhaseRun = {
    request: opts,
    state: target.state,
    task: target.task,
    session: new TddSession(opts.taskId, { phase: target.task.phase, records: target.task.records }),
    attempt,
    binding,
  };
  if (isRejectedRed(opts.phase, attempt)) return rejectRedAttempt(run);

  const advanced = run.session.advance({
    status: attempt.status,
    evidence: attempt.evidence,
    verification: attempt.verification,
    binding,
  });
  return persistAdvance(run, advanced);
}

/**
 * Runs one phase attempt once the target is loaded and the lock and pins hold: attempt, bind, classify,
 * then either reject (Red) or advance and persist.
 */
export async function executePhase(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  verifiable: VerifiableTask,
): Promise<Result<FeatureRunState>> {
  const attempt = await runAttempt(opts, verifiable);
  if (!attempt.ok) return attempt;
  const binding = await bindAttempt(opts, target, verifiable);
  if (!binding.ok) return binding;
  return classifyAndPersist(opts, target, attempt.value, binding.value);
}
