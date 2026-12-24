// packages/core/src/workflows/feature-workflow/finalize.ts
//
// Completion gate. Audits the persisted evidence chain of every task in execution order, then the
// freshness, journal-reconciliation and acceptance-contract gates, then the test-strength and review
// gates, then runs the full verification. A report is returned only when every gate holds.

import {
  Errors,
  type ImplementationPlan,
  type JournalEvent,
  type ProjectProfile,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { issueCompletionVerdict, recordPreVerificationState } from '../../work/issue-completion-verdict.js';
import { enforceFeatureContracts } from '../../acceptance-contracts/gate.js';
import { ProcessVerificationRunner } from '../../verification/process-runner.js';
import { appendJournalEvent } from '../journal.js';
import { refuseUnconfirmedEvidence } from '../journal-reconciliation.js';
import { reviewGateStatus } from '../review/review-next-action.js';
import {
  loadFeatureRunState,
  validateFeatureId,
  type FeatureRunState,
  type TaskRunState,
} from '../tdd-run-store.js';
import { hasCompleteChain, hasRedException, tddEvidenceMissing } from './chain.js';
import { type FeatureContext, loadFeatureContext } from './context.js';
import { auditStrengthEvidence, checkLockAndPins, findStaleTasks } from './gates.js';
import { refuseScopeBoundary } from './scope-boundary.js';
import type { FeatureRunReport, FeatureWorkflowOptions } from './types.js';

/** The state of every task in execution order. The chain audit has already proven each one exists. */
function tddEvidenceOf(state: FeatureRunState, executionOrder: readonly string[]): TaskRunState[] {
  return executionOrder.map((id) => state.tasks[id]) as TaskRunState[];
}

function refuseStaleEvidence(featureId: string, stale: readonly string[]): Result<never> {
  const reruns = stale.map((id) => `kit feature ${featureId} refactor ${id}`).join('; ');
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Refusing completion for ${featureId}: verification evidence is stale for ` +
        `tasks [${stale.join(', ')}] — it was recorded against an older tree state ` +
        `and the relevant files changed after the final check (or the record carries no ` +
        `diff fingerprint). Re-run each stale task's final check against the current files: ` +
        `${reruns} (SPEC §9.4).`,
    ),
  };
}

/**
 * Evidence proof for completion: every task's chain is complete (ADR-0018), every final check still
 * matches the tree (SPEC §9.4), every qualifying record is journaled (WF-01(b)), and the protected
 * acceptance contracts hold (WF-04). Returns the first refusal, or null.
 */
async function refuseUnprovenEvidence(
  opts: FeatureWorkflowOptions,
  plan: ImplementationPlan,
  state: FeatureRunState,
  executionOrder: readonly string[],
): Promise<Result<never> | null> {
  const incomplete = executionOrder.filter((id) => {
    const task = state.tasks[id];
    return !task || task.phase !== 'completed' || !hasCompleteChain(task.records, hasRedException(task), plan.storyKind);
  });
  if (incomplete.length > 0) return tddEvidenceMissing(opts.featureId, incomplete);

  // SPEC T1.4: green evidence from another tree state is not proof for the current change.
  const stale = await findStaleTasks(opts.projectRoot, plan, state, executionOrder);
  if (!stale.ok) return stale;
  if (stale.value.length > 0) return refuseStaleEvidence(opts.featureId, stale.value);

  // WF-01(b): the state is the authority for phases, but it is written by the same hand that could
  // forge it. Every qualifying record must also exist in the journal; a state record the journal never
  // saw means a forged chain or a truncated journal.
  const reconciliation = await refuseUnconfirmedEvidence(opts.projectRoot, opts.featureId, state);
  if (!reconciliation.ok) return reconciliation;

  // WF-04 (S1): a protected acceptance contract file for this feature requires its previously accepted
  // tests and compatibility facts to remain intact. No contract file is the opt-in off-switch.
  const contracts = await enforceFeatureContracts(opts.projectRoot, opts.featureId);
  if (!contracts.ok) return contracts;
  return null;
}

/**
 * Test-strength gate (ADR-0022): enforce mode only. Warn never blocks; gaps are visible via status.
 */
function refuseUnmetStrength(
  featureId: string,
  profile: ProjectProfile,
  tasks: readonly TaskRunState[],
): Result<never> | null {
  const strengthSettings = profile.verification?.strength;
  if (!strengthSettings?.enabled || strengthSettings.gateMode !== 'enforce') return null;
  const audit = auditStrengthEvidence(tasks, strengthSettings);
  if (audit.blocking.length === 0) return null;
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Test-strength gate refused completion for ${featureId}: tasks ` +
        `[${audit.blocking.map((t) => t.taskId).join(', ')}] do not clear the ` +
        `mutation-score threshold (${strengthSettings.threshold}%) — ` +
        `run \`kit feature ${featureId} strength <task-id>\` and strengthen ` +
        `the suite, or lower the threshold in .ai-kit/project.yml (ADR-0022).`,
    ),
  };
}

/** Review gate: enforced when the profile sets `review.required: true`. */
async function refuseUnreviewed(opts: FeatureWorkflowOptions, profile: ProjectProfile): Promise<Result<never> | null> {
  if (profile.review?.required !== true) return null;
  const gate = await reviewGateStatus(opts.projectRoot, opts.featureId);
  if (gate.ok) return null;
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Review gate refused completion for ${opts.featureId}: ${gate.reason} (profile sets review.required: true).`,
    ),
  };
}

/** Strength gate, then review gate. Returns the first refusal, or null. */
async function refuseUnclearedGates(
  opts: FeatureWorkflowOptions,
  profile: ProjectProfile,
  state: FeatureRunState,
  executionOrder: readonly string[],
): Promise<Result<never> | null> {
  const strengthRefusal = refuseUnmetStrength(opts.featureId, profile, tddEvidenceOf(state, executionOrder));
  if (strengthRefusal) return strengthRefusal;
  return refuseUnreviewed(opts, profile);
}

/**
 * Completion proof, in HEAD's order: criteria lock and control pins, the persisted state, the evidence
 * chain and freshness, journal reconciliation and acceptance contracts, then the strength and review
 * gates. Returns the state the report certifies, or the first refusal.
 */
async function proveCompletion(opts: FeatureWorkflowOptions, ctx: FeatureContext): Promise<Result<FeatureRunState>> {
  // Criteria lock (PORT-1, ADR-0033) then control pins (B-01): completion certifies evidence against the
  // criteria locked at grooming, and the plan, spec and profile pinned at start.
  const lockRefusal = await checkLockAndPins(opts.projectRoot, opts.featureId, ctx.plan);
  if (lockRefusal) return lockRefusal;

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return tddEvidenceMissing(opts.featureId, ctx.executionOrder);
  const state = stateRes.value;

  const scopeRefusal = await refuseScopeBoundary(opts.featureId, opts.projectRoot, ctx.plan);
  if (scopeRefusal) return scopeRefusal;

  const evidenceRefusal = await refuseUnprovenEvidence(opts, ctx.plan, state, ctx.executionOrder);
  if (evidenceRefusal) return evidenceRefusal;
  const gateRefusal = await refuseUnclearedGates(opts, ctx.profile, state, ctx.executionOrder);
  if (gateRefusal) return gateRefusal;
  return { ok: true, value: state };
}

/** Journals the completion event. A dry run journals its own status ('dry-run'), never a failure that did not run (WF-07). */
async function journalFinalized(
  opts: FeatureWorkflowOptions,
  verification: VerificationReport,
  finalStatus: 'passed' | 'failed',
): Promise<Result<JournalEvent>> {
  const isDryRun = opts.dryRun ?? false;
  return appendJournalEvent(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'workflow.finalized',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      status: isDryRun ? 'dry-run' : finalStatus,
      reportStatus: verification.status,
      checkCount: verification.checks.length,
      dryRun: isDryRun,
    },
  });
}

/** The full verification of the profile: real checks, or a dry run that skips every one. */
async function runVerification(opts: FeatureWorkflowOptions, profile: ProjectProfile): Promise<Result<VerificationReport>> {
  const runner = new ProcessVerificationRunner();
  return runner.run(profile, { cwd: opts.projectRoot, dryRun: opts.dryRun ?? false });
}

interface ProvenRun {
  readonly ctx: FeatureContext;
  readonly state: FeatureRunState;
  /** Absent on a dry run, which never issues a verdict. */
  readonly before: Awaited<ReturnType<typeof recordPreVerificationState>> | undefined;
  readonly start: number;
}

/** Runs the full verification, journals completion, issues the signed verdict, and builds the report. */
async function runAndReport(
  opts: FeatureWorkflowOptions,
  { ctx, state, before, start }: ProvenRun,
): Promise<Result<FeatureRunReport>> {
  const verifyRes = await runVerification(opts, ctx.profile);
  if (!verifyRes.ok) return verifyRes;
  const verification = verifyRes.value;

  const finalStatus = verification.status === 'passed' ? 'passed' : 'failed';
  const finalized = await journalFinalized(opts, verification, finalStatus);
  const completionVerdict = before && (await issueCompletionVerdict(opts, { before, finalized, verification }));

  return {
    ok: true,
    value: {
      featureId: opts.featureId,
      status: finalStatus,
      spec: ctx.spec,
      plan: ctx.plan,
      tasksExecuted: [...ctx.executionOrder],
      tddEvidence: tddEvidenceOf(state, ctx.executionOrder),
      verification,
      completionVerdict,
      durationMs: Date.now() - start,
    },
  };
}

export async function finalizeFeatureRun(opts: FeatureWorkflowOptions): Promise<Result<FeatureRunReport>> {
  const start = Date.now();
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  // Before the gates: an edit after a gate judged the tree must show as a change, not as the starting state.
  const before = opts.dryRun ? undefined : await recordPreVerificationState(opts);
  const ctxRes = await loadFeatureContext(opts);
  if (!ctxRes.ok) return ctxRes;

  const proof = await proveCompletion(opts, ctxRes.value);
  if (!proof.ok) return proof;
  return runAndReport(opts, { ctx: ctxRes.value, state: proof.value, before, start });
}

/**
 * One-shot entry point. This is an AUDIT, not a simulation: it refuses to report success without a
 * persisted, complete TDD evidence chain for every task in the plan's execution order.
 */
export async function runFeatureWorkflow(opts: FeatureWorkflowOptions): Promise<Result<FeatureRunReport>> {
  return finalizeFeatureRun(opts);
}
