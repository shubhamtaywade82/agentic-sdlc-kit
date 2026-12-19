// packages/core/src/workflows/feature-workflow/tdd-phase.ts
//
// Red / Green / Refactor phase driver (ADR-0018). Runs the task's own verification command, binds
// the verdict to the tree state, and advances the TDD state machine only when the phase invariant
// holds. A failed attempt is persisted and journaled either way.

import { createHash } from 'node:crypto';
import {
  Errors,
  type ImplementationPlan,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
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

/** Where the project profile lives, as the journal names it (the control pins digest the same file). */
const PROFILE_PATH = '.ai-kit/project.yml';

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

/** A plan task, with the plan it came from. Baseline and full-profile checks need no task command. */
interface PlannedTask {
  readonly plan: ImplementationPlan;
  readonly likelyFiles: PlanTask['likelyFiles'];
}

async function loadPlannedTask(opts: TddPhaseRequest): Promise<Result<PlannedTask>> {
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

/** The profile commands as one argv, `&&` between commands, so the record names every check it ran. */
function flattenedProfileCommand(report: VerificationReport): string[] {
  return report.checks.flatMap((check, i) => [...(i > 0 ? ['&&'] : []), ...(check.command ?? [check.id])]);
}

/** Digest of exactly what a full-profile verdict judged (the counterpart of evidenceIdOf). */
function profileEvidenceIdOf(command: readonly string[], report: VerificationReport): string {
  const checks = report.checks.map((c) => [c.id, c.status, c.command ?? null, c.errors ?? null]);
  return createHash('sha256').update(JSON.stringify([command, report.status, checks])).digest('hex');
}

function profileEvidenceOf(report: VerificationReport): string {
  return `profile:${report.status} checks=[${report.checks.map((c) => `${c.id}:${c.status}`).join(', ')}]`;
}

/**
 * KIT-024: the full project profile as phase evidence — the Baseline of a refactor story, and its
 * post-refactor check (ADR-0041: requiresBaseline, requiresPostVerification). The verdict carries a
 * verification and is bound to the tree state like a task-scoped attempt, so the completion chain and the
 * freshness gate judge it the same way. A failed run is persisted and journaled as `phase.failed`; the
 * phase does not move.
 */
async function runFullProfilePhase(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  planned: PlannedTask,
): Promise<Result<FeatureRunState>> {
  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;
  const runner = new ProcessVerificationRunner();
  const runRes = await runner.run(profileRes.value, {
    cwd: opts.projectRoot,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!runRes.ok) return runRes;
  const report = runRes.value;
  const status: 'passed' | 'failed' = report.status === 'passed' ? 'passed' : 'failed';
  const command = flattenedProfileCommand(report);
  const failedChecks = report.checks.filter((c) => c.status !== 'passed').map((c) => c.id);
  const verification: TddStepVerification = {
    taskId: opts.taskId,
    command,
    classification: status === 'passed' ? null : 'unclassified',
    reason:
      status === 'passed'
        ? 'full profile passed'
        : `full profile ${report.status}${failedChecks.length > 0 ? `: ${failedChecks.join(', ')}` : ''}`,
  };
  const binding = await bindEvidence(opts.projectRoot, opts.featureId, planned.likelyFiles, target.task.records.length);
  if (!binding.ok) return binding;

  const session = new TddSession(opts.taskId, { phase: target.task.phase, records: target.task.records });
  const evidence = profileEvidenceOf(report);
  const advanced = session.advance({ status, evidence, verification, binding: binding.value });
  target.task.phase = session.getCurrentPhase();
  target.task.records = [...session.getHistory()];
  target.state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(opts.projectRoot, target.state);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: advanced.ok ? 'phase.recorded' : 'phase.failed',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      phase: opts.phase,
      status,
      classification: verification.classification,
      advancedTo: advanced.ok ? session.getCurrentPhase() : null,
      evidence,
      evidenceId: profileEvidenceIdOf(command, report),
      verification,
      headSha: binding.value.headSha,
      diffFingerprint: binding.value.diffFingerprint,
      profile: { path: PROFILE_PATH, commands: report.checks.map((c) => c.command ?? []) },
    },
  });
  if (!advanced.ok) return { ok: false, error: advanced.error };
  return { ok: true, value: target.state };
}

/** ADR-0041: a refactor story's refactor phase is post-verification, judged by the full profile. */
function isFullProfilePhase(phase: TddPhaseRequest['phase'], plan: ImplementationPlan): boolean {
  return phase === 'baseline' || (phase === 'refactor' && plan.storyKind === 'refactor');
}

export async function runTddPhase(opts: TddPhaseRequest): Promise<Result<FeatureRunState>> {
  const target = await loadPhaseTarget(opts);
  if (!target.ok) return target;

  const planned = await loadPlannedTask(opts);
  if (!planned.ok) return planned;
  // Criteria lock (PORT-1, ADR-0033) then control pins (B-01): evidence may only be recorded against
  // the criteria locked at start and the plan, spec and profile the run pinned — baseline included.
  const refusal = await checkLockAndPins(opts.projectRoot, opts.featureId, planned.value.plan);
  if (refusal) return refusal;

  if (isFullProfilePhase(opts.phase, planned.value.plan)) {
    return runFullProfilePhase(opts, target.value, planned.value);
  }

  const verifiable = await loadVerifiableTask(opts);
  if (!verifiable.ok) return verifiable;
  return executePhase(opts, target.value, verifiable.value);
}
