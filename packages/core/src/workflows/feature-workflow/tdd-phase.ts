// packages/core/src/workflows/feature-workflow/tdd-phase.ts
//
// Red / Green / Refactor phase driver (ADR-0018). Runs the task's own verification command, binds
// the verdict to the tree state, and advances the TDD state machine only when the phase invariant
// holds. A failed attempt is persisted and journaled either way.

import { Errors, type ImplementationPlan, type Result } from '@agentic-sdlc-kit/contracts';
import { TddSession, type TddStepVerification } from '../../tdd/cycle.js';
import { loadPlan } from '../../planning/parser.js';
import { ProcessVerificationRunner, type ProcessResult } from '../../verification/process-runner.js';
import {
  loadFeatureRunState,
  saveFeatureRunState,
  type FeatureRunState,
  type TaskRunState,
} from '../tdd-run-store.js';
import { bindEvidence, evidenceFromProcessResult, evidenceIdOf, type EvidenceBinding } from './evidence.js';
import { checkLockAndPins } from './gates.js';
import { featurePlanDir, journal, loadProfile, unknownTaskRefusal } from './context.js';
import type { TddPhaseRequest } from './types.js';

type PlanTask = ImplementationPlan['tasks'][number];
type PlanVerification = NonNullable<PlanTask['verification']>;
type AdvanceOutcome = ReturnType<TddSession['advance']>;

interface PhaseTarget {
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
}

/** A task the plan can verify: its own command, its planned files, and the plan it came from. */
interface VerifiableTask {
  readonly plan: ImplementationPlan;
  readonly command: PlanVerification['command'];
  readonly likelyFiles: PlanTask['likelyFiles'];
}

/** One executed verification attempt, normalized for the phase invariant and the journal. */
interface PhaseAttempt {
  readonly result: ProcessResult;
  readonly status: 'passed' | 'failed';
  readonly verification: TddStepVerification;
  readonly evidence: string;
  readonly evidenceId: string;
}

/** Everything a phase needs once the attempt has run. */
interface PhaseRun {
  readonly request: TddPhaseRequest;
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
  readonly session: TddSession;
  readonly attempt: PhaseAttempt;
  readonly binding: EvidenceBinding;
}

async function loadPhaseTarget(opts: TddPhaseRequest): Promise<Result<PhaseTarget>> {
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = state.tasks[opts.taskId];
  if (!task) return unknownTaskRefusal(opts.featureId, opts.taskId);
  if (task.phase !== opts.phase) {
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

/**
 * The phase gate verifies the TASK'S OWN verification command, not the whole project profile
 * (ADR-0018 P1: task-scoped Red evidence). The plan is the authority for what that command is; a
 * plan we cannot load, or a task missing from it, fails closed.
 */
async function loadVerifiableTask(opts: TddPhaseRequest): Promise<Result<VerifiableTask>> {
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
  const verification = taskDef.verification;
  if (!verification || verification.command.length === 0) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${opts.taskId}' has no verification command in the plan — ` +
          `phase evidence requires a targeted verification (fail closed)`,
      ),
    };
  }
  return {
    ok: true,
    value: { plan, command: verification.command, likelyFiles: taskDef.likelyFiles },
  };
}

/**
 * Runs the task's verification command, bounded by the request timeout, and normalizes the verdict.
 * Real verification only: a dry run cannot produce Red/Green evidence.
 */
async function runAttempt(opts: TddPhaseRequest, task: VerifiableTask): Promise<Result<PhaseAttempt>> {
  const runner = new ProcessVerificationRunner();
  const runRes = await runner.runCommand(task.command, {
    cwd: opts.projectRoot,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!runRes.ok) return runRes;
  const result = runRes.value;

  const status: 'passed' | 'failed' = result.exitCode === 0 ? 'passed' : 'failed';
  return {
    ok: true,
    value: {
      result,
      status,
      verification: {
        taskId: opts.taskId,
        command: task.command,
        classification: result.classification,
        reason: result.reason,
      },
      evidence: evidenceFromProcessResult(result),
      evidenceId: evidenceIdOf(task.command, result),
    },
  };
}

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

/**
 * Runs one phase attempt once the target is loaded and the lock and pins hold: attempt, bind, classify,
 * then either reject (Red) or advance and persist.
 */
/**
 * SPEC T1.4: bind the verdict to the change it judged. Computed AFTER the command so the stamp
 * describes the files as they stood when the check finished.
 */
async function bindAttempt(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  verifiable: VerifiableTask,
): Promise<Result<EvidenceBinding>> {
  return bindEvidence(opts.projectRoot, opts.featureId, verifiable.likelyFiles, target.task.records.length);
}

/** A bound attempt is either rejected (Red only, persisted as evidence) or advances the phase. */
async function classifyAndPersist(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  attempt: PhaseAttempt,
  binding: EvidenceBinding,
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

async function executePhase(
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

async function runBaselinePhase(opts: TddPhaseRequest, target: PhaseTarget): Promise<Result<FeatureRunState>> {
  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;
  const profile = profileRes.value;
  const runner = new ProcessVerificationRunner();
  const runRes = await runner.run(profile, { cwd: opts.projectRoot });
  if (!runRes.ok) return runRes;
  const result = runRes.value;
  const status: 'passed' | 'failed' = result.status === 'passed' ? 'passed' : 'failed';

  const session = new TddSession(opts.taskId, { phase: target.task.phase, records: target.task.records });
  if (status === 'passed') {
    const advanced = session.advance({ status, evidence: `baseline:${result.status}` });
    if (!advanced.ok) return { ok: false, error: advanced.error };
  } else {
    session.recordRejected({ status, evidence: `baseline:${result.status}` });
  }
  target.task.phase = session.getCurrentPhase();
  target.task.records = [...session.getHistory()];
  target.state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(opts.projectRoot, target.state);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: 'phase.recorded',
    actor: opts.actor ?? { kind: 'human' },
    payload: { phase: 'baseline', status, advancedTo: status === 'passed' ? session.getCurrentPhase() : null },
  });
  if (status !== 'passed') {
    return { ok: false, error: Errors.verificationFailed(`Baseline verification failed for ${opts.featureId}`) };
  }
  return { ok: true, value: target.state };
}

export async function runTddPhase(opts: TddPhaseRequest): Promise<Result<FeatureRunState>> {
  const target = await loadPhaseTarget(opts);
  if (!target.ok) return target;

  if (opts.phase === 'baseline') {
    return runBaselinePhase(opts, target.value);
  }

  const verifiable = await loadVerifiableTask(opts);
  if (!verifiable.ok) return verifiable;
  // Criteria lock (PORT-1, ADR-0033) then control pins (B-01): evidence may only be recorded against
  // the criteria locked at start and the plan, spec and profile the run pinned.
  const refusal = await checkLockAndPins(opts.projectRoot, opts.featureId, verifiable.value.plan);
  if (refusal) return refusal;

  return executePhase(opts, target.value, verifiable.value);
}
