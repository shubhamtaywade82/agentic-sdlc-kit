// packages/core/src/workflows/feature-workflow.ts
//
// Phase-driven incremental feature workflow (ADR-0018).
//
// The agent — not the workflow — writes tests and implementations.
// The workflow is a phase driver: each `red` / `green` / `refactor`
// invocation runs real verification, records evidence into a persisted
// run state, and advances the TDD state machine only when the phase
// invariant holds:
//
//   red      verification MUST fail (the test targets missing behavior)
//   green    verification MUST pass (after real agent implementation)
//   refactor verification MUST pass again (behavior preserved)
//
// Completion is evidence-gated: the one-shot `runFeatureWorkflow`
// audits the persisted chain and fails with `TDD evidence missing`
// when any task lacks a complete Red -> Green -> Refactor chain.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  Errors,
  evaluateStrengthGate,
  type FeatureSpecification,
  type ImplementationPlan,
  type JournalActor,
  type ProjectProfile,
  type Result,
  type StrengthEvidence,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner } from '../discovery/repository-scanner.js';
import { diffFingerprint, resolveHeadSha } from './evidence-binding.js';
import { loadSpecification } from '../specification/parser.js';
import { checkReuseDecisions } from '../specification/validator.js';
import { loadPlan } from '../planning/parser.js';
import { enforceCriteriaLock, ensureCriteriaLock } from '../planning/criteria-lock.js';
import { enforceControlPins, ensureControlPins } from '../planning/control-pins.js';
import { TddSession, type TddStepRecord, type TddStepVerification } from '../tdd/cycle.js';
import { runStrengthCheck, type StrengthExecutor } from '../tdd/strength.js';
import { enforceFeatureContracts } from '../acceptance-contracts/gate.js';
import { DEFAULT_REDACTION_POLICY, redactSecrets } from '../secret-guard/redactor.js';
import { ProcessVerificationRunner, type ProcessResult } from '../verification/process-runner.js';
import { parseProfileFromYaml } from '../project-profile/serializer.js';
import {
  FEATURE_RUN_SCHEMA_VERSION,
  featureRunPath,
  loadFeatureRunState,
  saveFeatureRunState,
  validateFeatureId,
  type FeatureRunState,
  type RedException,
  type TaskRunState,
} from './tdd-run-store.js';
import { appendJournalEvent, type JournalAppendInput } from './journal.js';
import { refuseUnconfirmedEvidence } from './journal-reconciliation.js';
import { reviewGateStatus } from './review/review-next-action.js';
import { clarificationStatus } from '../elicitation/clarification.js';

export interface FeatureWorkflowOptions {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly dryRun?: boolean;
  /**
   * Who invoked the kit, recorded in the execution journal (ADR-0021
   * §3). The kit cannot infer agent vs. human at the CLI boundary; the
   * host declares itself. Default: an undeclared human.
   */
  readonly actor?: JournalActor;
}

export interface TddPhaseRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly phase: 'red' | 'green' | 'refactor';
  /**
   * Bounded execution time for the task's verification command
   * (default 60s). Exceeding it classifies the attempt as `timeout`,
   * which never satisfies a phase invariant.
   */
  readonly timeoutMs?: number;
  /** Journal actor (see FeatureWorkflowOptions.actor). */
  readonly actor?: JournalActor;
}

/**
 * Test-strength (mutation) phase request (ADR-0022). Runs AFTER a
 * task completes its Red -> Green -> Refactor chain: the budget and
 * settings come from the profile's `verification.strength` section;
 * `scope: diff` restricts mutation to the task's planned likelyFiles.
 * The executor is injectable for offline tests.
 */
export interface StrengthPhaseRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly actor?: JournalActor;
  /** Overrides the profile settings (CLI `--threshold`/`--budget-ms`); tests. */
  readonly overrides?: Partial<
    Pick<StrengthPhaseOverrides, 'threshold' | 'budgetMs' | 'scope' | 'gateMode'>
  >;
  readonly executor?: StrengthExecutor;
}

export interface StrengthPhaseOverrides {
  readonly threshold: number;
  readonly budgetMs: number;
  readonly scope: 'diff' | 'suite';
  readonly gateMode: 'warn' | 'enforce';
}

export interface FeatureRunReport {
  readonly featureId: string;
  readonly status: 'passed' | 'failed';
  readonly spec: FeatureSpecification;
  readonly plan: ImplementationPlan;
  readonly tasksExecuted: string[];
  /** Persisted Red -> Green -> Refactor evidence per executed task. */
  readonly tddEvidence: readonly TaskRunState[];
  readonly verification: VerificationReport;
  readonly durationMs: number;
}

interface FeatureContext {
  readonly profile: ProjectProfile;
  readonly spec: FeatureSpecification;
  readonly plan: ImplementationPlan;
  readonly executionOrder: readonly string[];
}

/**
 * Append a journal event WITHOUT blocking the workflow: the journal is
 * observability, never authority, and telemetry must not block the
 * evidence chain (the run-observer invariant). Events are awaited in
 * order so the chain sequence matches the executed sequence; only the
 * FAILURE is swallowed.
 */
async function journal(projectRoot: string, input: JournalAppendInput): Promise<void> {
  const res = await appendJournalEvent(projectRoot, input);
  // Observability only: a journal failure is deliberately not propagated —
  // the phase evidence in the run state is the authority, and telemetry
  // must not block the evidence chain (the run-observer invariant). A
  // missing event is visible via `kit journal <featureId> --verify`.
  void res;
}

async function loadProfile(root: string): Promise<Result<ProjectProfile>> {
  const p = path.join(root, '.ai-kit', 'project.yml');
  try {
    const yaml = await fs.readFile(p, 'utf8');
    return parseProfileFromYaml(yaml);
  } catch {
    return { ok: false, error: Errors.profileInvalid(`Missing project profile at ${p}`) };
  }
}

async function loadFeatureContext(opts: FeatureWorkflowOptions): Promise<Result<FeatureContext>> {
  const scanner = new FileSystemRepositoryScanner();
  const scanRes = await scanner.scan(opts.projectRoot);
  if (!scanRes.ok) return scanRes;

  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;

  const specDir = path.join(opts.projectRoot, 'docs', 'specifications', 'features', opts.featureId);
  const specRes = await loadSpecification(specDir);
  if (!specRes.ok) return specRes;
  if (profileRes.value.reuseDecisions?.required) {
    const reuseRes = checkReuseDecisions(specRes.value);
    if (!reuseRes.ok) return reuseRes;
  }

  // The spec's id must match the requested feature — a mismatch means the
  // directory contents belong to a different feature. Silent substitution
  // hides the problem (the 0.7.3 verification finding).
  if (specRes.value.id !== opts.featureId) {
    return {
      ok: false,
      error: Errors.specInvalid(
        `Specification id '${specRes.value.id}' does not match requested feature '${opts.featureId}' ` +
          `(loaded from ${specDir}).`,
      ),
    };
  }

  const planDir = path.join(opts.projectRoot, 'docs', 'plans', opts.featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;

  const { plan, analysis } = planRes.value;
  if (plan.featureId !== opts.featureId) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Plan featureId '${plan.featureId}' does not match requested feature '${opts.featureId}' ` +
          `(loaded from ${planDir}).`,
      ),
    };
  }

  const dangling = analysis.executionOrder.filter((id) => !plan.tasks.some((t) => t.id === id));
  if (dangling.length > 0) {
    return {
      ok: false,
      error: Errors.planInvalid(`Execution order references unknown tasks: ${dangling.join(', ')}`),
    };
  }

  return {
    ok: true,
    value: {
      profile: profileRes.value,
      spec: specRes.value,
      plan,
      executionOrder: analysis.executionOrder,
    },
  };
}

/**
 * Human-auditable, bounded evidence line for a task-targeted phase
 * verification: exit code, failure classification, and a redacted
 * excerpt of the output tail. Same redaction and excerpt bound as
 * profile-level evidence.
 */
/**
 * Digest of exactly what a verdict judged: the command, its exit, its
 * classification and its full output. A verdict names this id, so an audit
 * can tell whether two verdicts judged the same evidence.
 */
function evidenceIdOf(command: readonly string[], result: ProcessResult): string {
  return createHash('sha256')
    .update(JSON.stringify([command, result.exitCode, result.classification, result.output]))
    .digest('hex');
}

function evidenceFromProcessResult(result: ProcessResult): string {
  const flat = result.output.replace(/\s+/g, ' ').trim().slice(-300);
  const excerpt = flat
    ? redactSecrets(flat, DEFAULT_REDACTION_POLICY, 'tool-output').redactedText
    : 'no output';
  const classification = result.classification === null ? 'none' : result.classification;
  return `exit=${result.exitCode ?? 'none'} classification=${classification} — ${excerpt}`;
}

/**
 * A complete chain is Red(failed, classified `assertion`) then
 * Green(passed) then Refactor(passed), in order, each step verified by
 * the task's own verification command (ADR-0018 P1). Records written
 * by the pre-v2 engine (no `verification` metadata) do not count —
 * their evidence is unclassified and therefore cannot establish Red.
 */
/**
 * A complete chain is Red(failed, classified `assertion`) then
 * Green(passed) then Refactor(passed), in order, each step verified by
 * the task's own verification command (ADR-0018 P1) — or, with a
 * recorded human-approved exception (SPEC §7.6), Green then Refactor:
 * the exception substitutes for the missing Red, never for the other
 * steps. Records written by the pre-v2 engine (no `verification`
 * metadata) do not count — their evidence is unclassified and therefore
 * cannot establish Red.
 */
export function hasCompleteChain(records: readonly TddStepRecord[], redException = false): boolean {
  const isQualifyingRed = (r: TddStepRecord): boolean =>
    r.phase === 'red' && r.status === 'failed' && r.verification?.classification === 'assertion';
  const isQualifyingPass = (r: TddStepRecord): boolean =>
    r.status === 'passed' && r.verification !== undefined && r.verification.classification === null;

  let expectRed = !redException;
  let stage: 'green' | 'refactor' = 'green';
  for (const r of records) {
    if (expectRed) {
      if (isQualifyingRed(r)) expectRed = false;
      continue;
    }
    if (r.phase === stage && isQualifyingPass(r)) {
      if (stage === 'green') stage = 'refactor';
      else return true;
    }
  }
  return false;
}

/** The task's latest recorded red exception, if any (SPEC §7.6). */
function hasRedException(task: TaskRunState | undefined): boolean {
  return (task?.redExceptions?.length ?? 0) > 0;
}

function tddEvidenceMissing(featureId: string, taskIds: readonly string[]): Result<never> {  return {
    ok: false,
    error: Errors.verificationFailed(
      `TDD evidence missing for ${featureId}: tasks [${taskIds.join(', ')}] ` +
        `lack a complete Red -> Green -> Refactor evidence chain. ` +
        `Drive the phases: kit feature ${featureId} start, then red/green/refactor per task.`,
    ),
  };
}

/**
 * Stamp a check with the commit and the canonical fingerprint of the
 * task's planned files (SPEC §9.4). The output reference names the
 * durable run-state artifact and the record index inside it.
 */
async function bindEvidence(
  projectRoot: string,
  featureId: string,
  likelyFiles: readonly string[],
  recordIndex: number,
): Promise<Result<{ headSha: string; diffFingerprint: string; outputReference: string }>> {
  const fingerprint = await diffFingerprint(projectRoot, likelyFiles);
  if (!fingerprint.ok) return fingerprint;
  const statePath = featureRunPath(projectRoot, featureId);
  const relative = path.relative(projectRoot, statePath).split(path.sep).join('/');
  const reference = `${relative.startsWith('../') ? statePath : relative}#record=${recordIndex}`;
  return {
    ok: true,
    value: {
      headSha: await resolveHeadSha(projectRoot),
      diffFingerprint: fingerprint.value,
      outputReference: reference,
    },
  };
}

/**
 * SPEC §9.4: a completed task's final passing check must match the
 * current content of its relevant files. A record without a binding
 * (pre-T1.4) cannot prove freshness and is stale for completion; it is
 * refused, never rewritten.
 */
async function findStaleTasks(
  projectRoot: string,
  plan: ImplementationPlan,
  state: FeatureRunState,
  executionOrder: readonly string[],
): Promise<Result<readonly string[]>> {
  const stale: string[] = [];
  for (const id of executionOrder) {
    const records = state.tasks[id]?.records ?? [];
    const final = [...records].reverse().find((r) => r.phase === 'refactor' && r.status === 'passed');
    if (!final || final.diffFingerprint === undefined) {
      stale.push(id);
      continue;
    }
    const taskDef = plan.tasks.find((t) => t.id === id);
    const current = await diffFingerprint(projectRoot, taskDef?.likelyFiles ?? []);
    if (!current.ok) return current;
    if (current.value !== final.diffFingerprint) stale.push(id);
  }
  return { ok: true, value: stale };
}

/**
 * Audit the strength gate for finalize (ADR-0022). Returns the failing
 * tasks when `gateMode: enforce` and any completed task's latest
 * strength evidence does not clear the threshold (or is missing /
 * incomplete — an unknown score must not certify). In `warn` mode this
 * never blocks; gaps are visible via `kit feature <id> status`.
 */
function auditStrengthEvidence(
  tasks: readonly TaskRunState[],
  settings: { threshold: number; gateMode: 'warn' | 'enforce' },
): { blocking: readonly TaskRunState[]; warnings: readonly string[] } {
  if (settings.gateMode !== 'enforce') {
    const warnings = tasks
      .filter((t) => t.phase === 'completed')
      .map((t) => {
        const latest = latestStrengthOf(t);
        if (latest === undefined) return `${t.taskId}: no strength evidence recorded (warn)`;
        return `${t.taskId}: ${latest.summary} (warn)`;
      });
    return { blocking: [], warnings };
  }
  const blocking = tasks.filter((t) => {
    if (t.phase !== 'completed') return false; // chain gate covers these
    const latest = latestStrengthOf(t);
    if (latest === undefined) return true; // required but never measured
    return evaluateStrengthGate(latest, 'enforce').block;
  });
  return {
    blocking,
    warnings: blocking.map(
      (t) =>
        `${t.taskId}: strength gate not cleared — ` +
        (latestStrengthOf(t)?.summary ?? 'no strength evidence recorded'),
    ),
  };
}

/** Latest strength evidence of a task from its persisted records. */
function latestStrengthOf(task: TaskRunState): StrengthEvidence | undefined {
  for (let i = task.records.length - 1; i >= 0; i--) {
    const s = task.records[i]?.strength;
    if (s !== undefined) return s;
  }
  return undefined;
}

export async function startFeatureRun(
  opts: FeatureWorkflowOptions,
): Promise<Result<FeatureRunState>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  // Clarification gate (Discovery & Clarification): a gated feature cannot start while a
  // blocking question that applies to its stacks has no user answer. Checked before the plan
  // is read, so the refusal names the human decision rather than a downstream symptom.
  const clarification = await clarificationStatus(opts.projectRoot, opts.featureId);
  if (!clarification.ok) return { ok: false, error: clarification.error };
  if (clarification.value.blocked) {
    const open = clarification.value.missing.map((q) => q.id).join(', ');
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Clarification gate refused start for ${opts.featureId}: ${clarification.value.missing.length} ` +
          `blocking question(s) unanswered (${open}). Answer them with \`kit elicit ${opts.featureId}\` in a ` +
          `terminal. A feature that predates the gate is exempted by a human: \`kit elicit ${opts.featureId} ` +
          `--exempt --reason "<why>"\`.`,
      ),
    };
  }

  const ctxRes = await loadFeatureContext(opts);
  if (!ctxRes.ok) return ctxRes;

  const existing = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (existing.ok) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Feature run for ${opts.featureId} already exists — continue with ` +
          `\`kit feature ${opts.featureId} status\` (starting over would discard evidence)`,
      ),
    };
  }
  const hasCorruptFile = await fs
    .access(featureRunPath(opts.projectRoot, opts.featureId))
    .then(() => true, () => false);
  if (hasCorruptFile) return existing;

  // Grooming (PORT-1, ADR-0033): lock the plan's acceptance criteria
  // before any evidence exists. Every later phase and the finalize gate
  // compare the plan against this lock; drift refuses until a human
  // re-locks with `kit accept-changes`. A pre-existing lock is honored
  // (idempotent start) but only when it matches the plan AND the journal.
  const actor = opts.actor ?? { kind: 'human' };
  const lockRes = await ensureCriteriaLock(
    opts.projectRoot,
    opts.featureId,
    ctxRes.value.plan,
    actor,
  );
  if (!lockRes.ok) return lockRes;

  // Control pins (B-01): the plan directory, the spec directory and the profile are pinned by the
  // journal the moment the run starts. A pinned feature whose artifacts moved, or a started run with
  // no pin, refuses rather than re-pinning over the change.
  const pinRes = await ensureControlPins(opts.projectRoot, opts.featureId, actor);
  if (!pinRes.ok) return pinRes;

  const now = new Date().toISOString();
  const state: FeatureRunState = {
    schemaVersion: FEATURE_RUN_SCHEMA_VERSION,
    featureId: opts.featureId,
    createdAt: now,
    updatedAt: now,
    tasks: {},
  };
  for (const taskId of ctxRes.value.executionOrder) {
    state.tasks[taskId] = { taskId, phase: 'red', records: [] };
  }
  await saveFeatureRunState(opts.projectRoot, state);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'workflow.started',
    actor,
    payload: {
      taskCount: ctxRes.value.executionOrder.length,
      executionOrder: [...ctxRes.value.executionOrder],
    },
  });
  // The lock's own hash goes on the record the moment grooming creates
  // it: the phase gates refuse a lock whose hash the journal never saw
  // (an unjournaled lock is exactly the rewrite only `kit accept-changes`
  // may perform). `created: false` means the journal already carries it.
  if (lockRes.value.created) {
    await journal(opts.projectRoot, {
      featureId: opts.featureId,
      kind: 'criteria.locked',
      actor,
      payload: {
        lockHash: lockRes.value.lock.lockHash,
        taskCount: lockRes.value.lock.entries.length,
        criteriaCount: lockRes.value.lock.entries.reduce(
          (sum, e) => sum + e.criteria.length,
          0,
        ),
      },
    });
  }
  return { ok: true, value: state };
}

export async function getFeatureRunState(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureRunState>> {
  return loadFeatureRunState(projectRoot, featureId);
}

export async function runTddPhase(opts: TddPhaseRequest): Promise<Result<FeatureRunState>> {
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = state.tasks[opts.taskId];
  if (!task) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Unknown task '${opts.taskId}' in feature run ${opts.featureId}`,
      ),
    };
  }
  if (task.phase !== opts.phase) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Phase mismatch for ${opts.taskId}: run is in phase '${task.phase}' ` +
          `but '${opts.phase}' was requested`,
      ),
    };
  }

  // The phase gate verifies the TASK'S OWN verification command, not the
  // whole project profile (ADR-0018 P1: task-scoped Red evidence). The
  // plan is the authority for what that command is; a plan we cannot
  // load, or a task missing from it, fails closed.
  const planRes = await loadPlan(path.join(opts.projectRoot, 'docs', 'plans', opts.featureId));
  if (!planRes.ok) return planRes;

  const taskDef = planRes.value.plan.tasks.find((t) => t.id === opts.taskId);
  if (!taskDef) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${opts.taskId}' exists in the run state but not in the plan for ` +
          `${opts.featureId} — the plan and run state have diverged; refusing to verify`,
      ),
    };
  }
  if (!taskDef.verification || taskDef.verification.command.length === 0) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${opts.taskId}' has no verification command in the plan — ` +
          `phase evidence requires a targeted verification (fail closed)`,
      ),
    };
  }

  // Criteria lock gate (PORT-1, ADR-0033): evidence may only be recorded
  // against the acceptance criteria locked when the run started — a
  // plan edited mid-run (criteria text, added or removed tasks) refuses
  // until a human accepts the change.
  const lockCheck = await enforceCriteriaLock(
    opts.projectRoot,
    opts.featureId,
    planRes.value.plan,
  );
  if (!lockCheck.ok) return lockCheck;
  // Control pins (B-01): the phase runs the plan's own verification command, so the plan, spec and
  // profile it was judged against must still be the ones the run pinned.
  const pinCheck = await enforceControlPins(opts.projectRoot, opts.featureId);
  if (!pinCheck.ok) return pinCheck;

  // Real verification only: a dry run cannot produce Red/Green evidence.
  const runner = new ProcessVerificationRunner();
  const runRes = await runner.runCommand(taskDef.verification.command, {
    cwd: opts.projectRoot,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!runRes.ok) return runRes;
  const result = runRes.value;

  const status: 'passed' | 'failed' = result.exitCode === 0 ? 'passed' : 'failed';
  const verification: TddStepVerification = {
    taskId: opts.taskId,
    command: taskDef.verification.command,
    classification: result.classification,
    reason: result.reason,
  };
  const evidence = evidenceFromProcessResult(result);
  const evidenceId = evidenceIdOf(taskDef.verification.command, result);

  // SPEC T1.4: bind the verdict to the change it judged. Computed
  // AFTER the command so the stamp describes the files as they stood
  // when the check finished.
  const bindingRes = await bindEvidence(
    opts.projectRoot,
    opts.featureId,
    taskDef.likelyFiles,
    task.records.length,
  );
  if (!bindingRes.ok) return bindingRes;
  const binding = bindingRes.value;

  const session = new TddSession(opts.taskId, { phase: task.phase, records: task.records });

  // Red classification gate (ADR-0018 P1): a failed command establishes
  // Red ONLY when the failure is a real assertion failure of the
  // targeted test. Compilation, dependency, discovery, environment,
  // timeout, and unclassified failures are recorded as rejected attempts
  // (real, auditable evidence) but do NOT advance the phase. Prefer a
  // false-negative Red over a false-positive Red.
  if (opts.phase === 'red' && status === 'failed' && result.classification !== 'assertion') {
    session.recordRejected({ status, evidence, verification, binding });
    task.phase = session.getCurrentPhase();
    task.records = [...session.getHistory()];
    state.updatedAt = new Date().toISOString();
    await saveFeatureRunState(opts.projectRoot, state);
    await journal(opts.projectRoot, {
      featureId: opts.featureId,
      taskId: opts.taskId,
      kind: 'phase.rejected',
      actor: opts.actor ?? { kind: 'human' },
      payload: {
        phase: 'red',
        classification: result.classification,
        reason: result.reason,
        evidence,
        evidenceId,
        headSha: binding.headSha,
        diffFingerprint: binding.diffFingerprint,
      },
    });
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Red phase evidence rejected for ${opts.taskId}: the targeted verification ` +
          `failed with classification '${result.classification}' (${result.reason}). ` +
          `Only an assertion failure establishes Red — fix the underlying problem ` +
          `(compile error, missing dependency, missing test, environment, or timeout) ` +
          `and run red again.`,
      ),
    };
  }

  const advanceRes = session.advance({ status, evidence, verification, binding });

  // Persist the attempt either way: a failed phase attempt (e.g. Green
  // before the implementation actually works) is real, auditable evidence.
  task.phase = session.getCurrentPhase();
  task.records = [...session.getHistory()];
  state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(opts.projectRoot, state);

  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: advanceRes.ok ? 'phase.recorded' : 'phase.failed',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      phase: opts.phase,
      status,
      classification: result.classification,
      advancedTo: advanceRes.ok ? session.getCurrentPhase() : null,
      evidence,
      evidenceId,
      headSha: binding.headSha,
      diffFingerprint: binding.diffFingerprint,
    },
  });

  if (!advanceRes.ok) return { ok: false, error: advanceRes.error };
  return { ok: true, value: state };
}

/**
 * Run the optional test-strength (mutation) measurement for a task
 * (ADR-0022) and record it as persisted + journaled evidence.
 *
 * Preconditions (fail closed):
 *   - the feature run exists and the task belongs to it;
 *   - the task's TDD chain is COMPLETE (strength is post-refactor);
 *   - the profile enables `verification.strength` (opt-in).
 *
 * Behavior:
 *   - the budget is a hard cap — a timeout records `incomplete`
 *     evidence instead of hanging;
 *   - `scope: diff` restricts mutation to the task's planned
 *     likelyFiles; `scope: suite` runs the tool's whole target set;
 *   - the measurement is journaled (`strength.recorded`) and stored on
 *     the task's records (latest one wins in audits);
 *   - the gate decision (`enforce` below threshold) is returned to
 *     the caller — recording never blocks; FINALIZE enforces.
 */
export async function runStrengthPhase(
  opts: StrengthPhaseRequest,
): Promise<Result<{ state: FeatureRunState; evidence: StrengthEvidence; blocked: boolean }>> {
  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = state.tasks[opts.taskId];
  if (!task) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Unknown task '${opts.taskId}' in feature run ${opts.featureId}`,
      ),
    };
  }
  if (task.phase !== 'completed' || !hasCompleteChain(task.records, hasRedException(task))) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Strength requires a completed Red -> Green -> Refactor chain for ` +
          `${opts.taskId} (current phase: '${task.phase}') — strength measures the ` +
          `finished suite, never a moving target`,
      ),
    };
  }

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

  const planRes = await loadPlan(path.join(opts.projectRoot, 'docs', 'plans', opts.featureId));
  if (!planRes.ok) return planRes;
  const taskDef = planRes.value.plan.tasks.find((t) => t.id === opts.taskId);
  if (!taskDef) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Task '${opts.taskId}' exists in the run state but not in the plan for ` +
          `${opts.featureId} — the plan and run state have diverged; refusing to verify`,
      ),
    };
  }

  // Criteria lock gate (PORT-1, ADR-0033): strength certifies a suite
  // built against locked criteria; drift refuses first.
  const lockCheck = await enforceCriteriaLock(
    opts.projectRoot,
    opts.featureId,
    planRes.value.plan,
  );
  if (!lockCheck.ok) return lockCheck;
  const pinCheck = await enforceControlPins(opts.projectRoot, opts.featureId);
  if (!pinCheck.ok) return pinCheck;

  const settings = {
    enabled: true,
    threshold: opts.overrides?.threshold ?? configured?.threshold ?? 60,
    budgetMs: opts.overrides?.budgetMs ?? configured?.budgetMs ?? 300_000,
    scope: opts.overrides?.scope ?? configured?.scope ?? ('diff' as const),
    gateMode: opts.overrides?.gateMode ?? configured?.gateMode ?? ('warn' as const),
  };

  const evidenceRes = await runStrengthCheck({
    cwd: opts.projectRoot,
    stack: profileRes.value.stack[0] ?? '',
    settings,
    scopeFiles: taskDef.likelyFiles,
    packageManager: undefined,
    taskId: opts.taskId,
    ...(opts.executor !== undefined ? { executor: opts.executor } : {}),
  });
  if (!evidenceRes.ok) return evidenceRes;
  const evidence = evidenceRes.value;

  const session = new TddSession(opts.taskId, { phase: task.phase, records: task.records });
  const recordRes = session.recordStrength(evidence);
  if (!recordRes.ok) return { ok: false, error: recordRes.error };
  task.records = [...session.getHistory()];
  state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(opts.projectRoot, state);

  const gate = evaluateStrengthGate(evidence, settings.gateMode);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: 'strength.recorded',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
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
      gateBlocked: gate.block,
      summary: evidence.summary,
    },
  });

  return { ok: true, value: { state, evidence, blocked: gate.block } };
}

export async function finalizeFeatureRun(
  opts: FeatureWorkflowOptions,
): Promise<Result<FeatureRunReport>> {
  const start = Date.now();
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  const ctxRes = await loadFeatureContext(opts);
  if (!ctxRes.ok) return ctxRes;
  const { profile, spec, plan, executionOrder } = ctxRes.value;

  // Criteria lock gate (PORT-1, ADR-0033): completion certifies evidence
  // against the criteria locked at grooming — the plan may not have
  // changed behind the run's back on the way out either.
  const lockCheck = await enforceCriteriaLock(opts.projectRoot, opts.featureId, plan);
  if (!lockCheck.ok) return lockCheck;
  // Control pins (B-01): completion certifies evidence against the plan, spec and profile the run
  // pinned at start, not whatever they have become.
  const pinCheck = await enforceControlPins(opts.projectRoot, opts.featureId);
  if (!pinCheck.ok) return pinCheck;

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return tddEvidenceMissing(opts.featureId, executionOrder);

  const incomplete = executionOrder.filter((id) => {
    const task = stateRes.value.tasks[id];
    return !task || task.phase !== 'completed' || !hasCompleteChain(task.records, hasRedException(task));
  });
  if (incomplete.length > 0) return tddEvidenceMissing(opts.featureId, incomplete);

  // SPEC T1.4: green evidence from another tree state is not proof
  // for the current change. Recompute each task's diff fingerprint and
  // refuse completion when the relevant files moved after the final
  // check (or the record predates binding and cannot prove freshness).
  const stale = await findStaleTasks(opts.projectRoot, plan, stateRes.value, executionOrder);
  if (!stale.ok) return stale;
  if (stale.value.length > 0) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Refusing completion for ${opts.featureId}: verification evidence is stale for ` +
          `tasks [${stale.value.join(', ')}] — it was recorded against an older tree state ` +
          `and the relevant files changed after the final check (or the record carries no ` +
          `diff fingerprint). Re-run the task's red/green/refactor chain against the current ` +
          `files (SPEC §9.4).`,
      ),
    };
  }

  // WF-01(b): the state is the authority for phases, but it is written
  // by the same hand that could forge it — even hash-chained (#251),
  // unkeyed digests can be recomputed. Every QUALIFYING record of every
  // completed task must also exist in the journal (appended at run time
  // by the same process that advanced the phase, hashed with a chain the
  // state does not control). A state record the journal never saw means
  // a forged chain or a truncated journal: refuse completion.
  const reconciliation = await refuseUnconfirmedEvidence(
    opts.projectRoot,
    opts.featureId,
    stateRes.value,
  );
  if (!reconciliation.ok) return reconciliation;

  // WF-04 (S1): when a protected acceptance contract file exists for
  // this feature (docs/acceptance-contracts/<featureId>.json), completion
  // requires that previously accepted tests and declared compatibility
  // facts remain intact against their immutable base commits — a later
  // ticket can no longer silently weaken earlier tests while the suite
  // stays green. No contract file is the opt-in off-switch.
  const contracts = await enforceFeatureContracts(opts.projectRoot, opts.featureId);
  if (!contracts.ok) return contracts;

  // Strength gate (ADR-0022): when the profile enables strength with
  // gateMode enforce, a completed task without strength evidence — or
  // with evidence below threshold / incomplete — refuses completion.
  // warn mode never blocks (observability only).
  const strengthSettings = profile.verification?.strength;
  if (strengthSettings?.enabled && strengthSettings.gateMode === 'enforce') {
    const tddEvidenceTasks = executionOrder.map((id) => stateRes.value.tasks[id]) as TaskRunState[];
    const audit = auditStrengthEvidence(tddEvidenceTasks, strengthSettings);
    if (audit.blocking.length > 0) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Test-strength gate refused completion for ${opts.featureId}: tasks ` +
            `[${audit.blocking.map((t) => t.taskId).join(', ')}] do not clear the ` +
            `mutation-score threshold (${strengthSettings.threshold}%) — ` +
            `run \`kit feature ${opts.featureId} strength <task-id>\` and strengthen ` +
            `the suite, or lower the threshold in .ai-kit/project.yml (ADR-0022).`,
        ),
      };
    }
  }

  if (profile.review?.required === true) {
    const gate = await reviewGateStatus(opts.projectRoot, opts.featureId);
    if (!gate.ok) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Review gate refused completion for ${opts.featureId}: ${gate.reason} (profile sets review.required: true).`,
        ),
      };
    }
  }

  const runner = new ProcessVerificationRunner();
  const verifyRes = await runner.run(profile, {
    cwd: opts.projectRoot,
    dryRun: opts.dryRun ?? false,
  });
  if (!verifyRes.ok) return verifyRes;

  const tddEvidence = executionOrder.map((id) => stateRes.value.tasks[id]) as TaskRunState[];

  const isDryRun = opts.dryRun ?? false;
  const finalStatus = verifyRes.value.status === 'passed' ? 'passed' : 'failed';
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'workflow.finalized',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      // A dry run journals its own status ('dry-run'): every check is
      // skipped by design, so the rollup is 'blocked' and calling it
      // 'failed' pollutes the executed record with a failure that never
      // ran (WF-07). `reportStatus` keeps the honest rollup.
      status: isDryRun ? 'dry-run' : finalStatus,
      reportStatus: verifyRes.value.status,
      checkCount: verifyRes.value.checks.length,
      dryRun: isDryRun,
    },
  });

  return {
    ok: true,
    value: {
      featureId: opts.featureId,
      status: finalStatus,
      spec,
      plan,
      tasksExecuted: [...executionOrder],
      tddEvidence,
      verification: verifyRes.value,
      durationMs: Date.now() - start,
    },
  };
}

/**
 * One-shot entry point. This is now an AUDIT, not a simulation: it
 * refuses to report success without a persisted, complete TDD evidence
 * chain for every task in the plan's execution order.
 */
export async function runFeatureWorkflow(
  opts: FeatureWorkflowOptions,
): Promise<Result<FeatureRunReport>> {
  return finalizeFeatureRun(opts);
}

/** A human-approved exception to the Red requirement (SPEC §7.6). */
export interface RedExceptionRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly approvedBy: string;
  readonly reason: string;
  readonly actor?: JournalActor;
}

/**
 * Record a human-approved exception to the Red requirement (SPEC §7.6):
 * approver and reason are mandatory, the exception is appended to the
 * task state (never rewritten), and the journal carries the event so
 * the audit can see who authorized what, when.
 */
export async function recordRedException(
  opts: RedExceptionRequest,
): Promise<Result<FeatureRunState>> {
  if (opts.approvedBy.trim() === '' || opts.reason.trim() === '') {
    return {
      ok: false,
      error: Errors.contractInvalid(
        'A red exception requires a non-empty approver and reason (SPEC §7.6) — ' +
          `an unrecorded exception is a silent pass, which the gate refuses`,
      ),
    };
  }

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = state.tasks[opts.taskId];
  if (!task) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Unknown task '${opts.taskId}' in feature run ${opts.featureId}`,
      ),
    };
  }

  const exception: RedException = {
    approvedBy: opts.approvedBy,
    reason: opts.reason,
    recordedAt: new Date().toISOString(),
  };
  task.redExceptions = [...(task.redExceptions ?? []), exception];
  state.updatedAt = exception.recordedAt;
  await saveFeatureRunState(opts.projectRoot, state);

  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: 'red.exception',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      approvedBy: exception.approvedBy,
      reason: exception.reason,
      recordedAt: exception.recordedAt,
    },
  });
  return { ok: true, value: state };
}
