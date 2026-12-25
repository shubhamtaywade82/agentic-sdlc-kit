// packages/core/src/workflows/feature-workflow/strength-phase.ts
//
// Test-strength (mutation) phase (ADR-0022). Runs AFTER a task completes its Red -> Green -> Refactor
// chain. The measurement is budgeted, persisted on the task's records and journaled. Recording never
// blocks: the gate decision is returned to the caller, and finalize enforces it.

import {
  Errors,
  evaluateStrengthGate,
  type ImplementationPlan,
  type ProjectProfile,
  type Result,
  type StrengthEvidence,
} from '@agentic-sdlc-kit/contracts';
import { runStrengthCheck } from '../../tdd/strength.js';
import { TddSession } from '../../tdd/cycle.js';
import { loadPlan } from '../../planning/parser.js';
import {
  loadFeatureRunState,
  ownTask,
  saveFeatureRunState,
  type FeatureRunState,
  type TaskRunState,
} from '../tdd-run-store.js';
import { hasCompleteChain, hasRedException } from './chain.js';
import { checkLockAndPins } from './gates.js';
import { featurePlanDir, journal, loadProfile, unknownTaskRefusal } from './context.js';
import type { StrengthPhaseOverrides, StrengthPhaseRequest } from './types.js';

type PlanTask = ImplementationPlan['tasks'][number];
type ProfileStrength = NonNullable<NonNullable<ProjectProfile['verification']>['strength']>;

interface StrengthTarget {
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
}

interface StrengthProfile {
  readonly stack: string;
  readonly configured: ProfileStrength | undefined;
}

interface StrengthPlanTask {
  readonly plan: ImplementationPlan;
  readonly likelyFiles: PlanTask['likelyFiles'];
}

interface StrengthRecordInput {
  readonly request: StrengthPhaseRequest;
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
  readonly evidence: StrengthEvidence;
  readonly gateMode: StrengthPhaseOverrides['gateMode'];
}

export interface StrengthPhaseOutcome {
  readonly state: FeatureRunState;
  readonly evidence: StrengthEvidence;
  readonly blocked: boolean;
}

/**
 * Preconditions 1-2: the run exists, the task belongs to it, and its TDD chain is COMPLETE (strength
 * is post-refactor: it measures the finished suite, never a moving target).
 */
async function loadStrengthTarget(opts: StrengthPhaseRequest): Promise<Result<StrengthTarget>> {
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = ownTask(state, opts.taskId);
  if (!task) return unknownTaskRefusal(opts.featureId, opts.taskId);

  const planRes = await loadPlan(featurePlanDir(opts.projectRoot, opts.featureId));
  const storyKind = planRes.ok ? planRes.value.plan.storyKind : undefined;
  if (task.phase !== 'completed' || !hasCompleteChain(task.records, hasRedException(task), storyKind)) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Strength requires a completed Red -> Green -> Refactor chain for ` +
          `${opts.taskId} (current phase: '${task.phase}') — strength measures the ` +
          `finished suite, never a moving target`,
      ),
    };
  }
  return { ok: true, value: { state, task } };
}

/**
 * Precondition 3: the profile enables `verification.strength` (opt-in). Explicit overrides (the CLI
 * flags) bypass the enable check.
 */
async function loadStrengthProfile(opts: StrengthPhaseRequest): Promise<Result<StrengthProfile>> {
  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;

  const configured = profileRes.value.verification?.strength;
  if (!configured?.enabled && opts.overrides === undefined) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Test-strength is not enabled for this project — add a ` +
          `verification.strength section to .ai-kit/project.yml (enabled: true), ` +
          `see ADR-0022. The default is opt-in on purpose.`,
      ),
    };
  }
  return { ok: true, value: { stack: profileRes.value.stack[0] ?? '', configured } };
}

/** Precondition 4: the plan defines the task. */
async function loadStrengthPlanTask(opts: StrengthPhaseRequest): Promise<Result<StrengthPlanTask>> {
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

/** Overrides win over the profile; the profile wins over the defaults (60%, 300s, diff, warn). */
function resolveSettings(opts: StrengthPhaseRequest, configured: ProfileStrength | undefined) {
  return {
    enabled: true,
    threshold: opts.overrides?.threshold ?? configured?.threshold ?? 60,
    budgetMs: opts.overrides?.budgetMs ?? configured?.budgetMs ?? 300_000,
    scope: opts.overrides?.scope ?? configured?.scope ?? ('diff' as const),
    gateMode: opts.overrides?.gateMode ?? configured?.gateMode ?? ('warn' as const),
  };
}

type StrengthSettings = ReturnType<typeof resolveSettings>;

/** Runs the budgeted mutation measurement over the task's planned files. */
async function measureTask(
  opts: StrengthPhaseRequest,
  profile: StrengthProfile,
  planTask: StrengthPlanTask,
  settings: StrengthSettings,
): Promise<Result<StrengthEvidence>> {
  return runStrengthCheck({
    cwd: opts.projectRoot,
    stack: profile.stack,
    settings,
    scopeFiles: planTask.likelyFiles,
    packageManager: undefined,
    taskId: opts.taskId,
    ...(opts.executor !== undefined ? { executor: opts.executor } : {}),
  });
}

/** The journal payload for a measurement. Key order is part of the audit record. */
function strengthPayload(evidence: StrengthEvidence, gateBlocked: boolean) {
  return {
    tool: evidence.tool,
    status: evidence.status,
    score: evidence.score ?? null,
    threshold: evidence.threshold,
    scope: evidence.scope,
    mutantsGenerated: evidence.mutantsGenerated,
    mutantsKilled: evidence.mutantsKilled,
    mutantsSurvived: evidence.mutantsSurvived,
    durationMs: evidence.durationMs,
    budgetMs: evidence.budgetMs,
    gateBlocked,
    summary: evidence.summary,
  };
}

/**
 * Persists and journals the measurement. Recording never blocks: the gate decision is returned to
 * the caller, and FINALIZE enforces it.
 */
async function recordStrength(input: StrengthRecordInput): Promise<Result<StrengthPhaseOutcome>> {
  const { request, state, task, evidence } = input;
  const session = new TddSession(request.taskId, { phase: task.phase, records: task.records });
  const recordRes = session.recordStrength(evidence);
  if (!recordRes.ok) return { ok: false, error: recordRes.error };
  task.records = [...session.getHistory()];
  state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(request.projectRoot, state);

  const gate = evaluateStrengthGate(evidence, input.gateMode);
  await journal(request.projectRoot, {
    featureId: request.featureId,
    taskId: request.taskId,
    kind: 'strength.recorded',
    actor: request.actor ?? { kind: 'human' },
    payload: strengthPayload(evidence, gate.block),
  });
  return { ok: true, value: { state, evidence, blocked: gate.block } };
}

export async function runStrengthPhase(opts: StrengthPhaseRequest): Promise<Result<StrengthPhaseOutcome>> {
  const target = await loadStrengthTarget(opts);
  if (!target.ok) return target;

  const profile = await loadStrengthProfile(opts);
  if (!profile.ok) return profile;

  const planTask = await loadStrengthPlanTask(opts);
  if (!planTask.ok) return planTask;
  // Criteria lock gate (PORT-1, ADR-0033): strength certifies a suite built against locked criteria;
  // drift refuses first.
  const refusal = await checkLockAndPins(opts.projectRoot, opts.featureId, planTask.value.plan);
  if (refusal) return refusal;

  const settings = resolveSettings(opts, profile.value.configured);
  const evidenceRes = await measureTask(opts, profile.value, planTask.value, settings);
  if (!evidenceRes.ok) return evidenceRes;

  return recordStrength({
    request: opts,
    state: target.value.state,
    task: target.value.task,
    evidence: evidenceRes.value,
    gateMode: settings.gateMode,
  });
}
