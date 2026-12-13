// packages/core/src/workflows/feature-workflow/finalize.ts
//
// Completion gate. Audits the persisted evidence chain of every task in execution order, then the
// freshness, journal-reconciliation and acceptance-contract gates, then the test-strength and review
// gates, then runs the full verification. A report is returned only when every gate holds.

import {
  Errors,
  type ImplementationPlan,
  type ProjectProfile,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { enforceFeatureContracts } from '../../acceptance-contracts/gate.js';
import { ProcessVerificationRunner } from '../../verification/process-runner.js';
import { refuseUnconfirmedEvidence } from '../journal-reconciliation.js';
import { reviewGateStatus } from '../review/review-next-action.js';
import {
  loadFeatureRunState,
  validateFeatureId,
  type FeatureRunState,
  type TaskRunState,
} from '../tdd-run-store.js';
import { hasCompleteChain, hasRedException, tddEvidenceMissing } from './chain.js';
import { journal, loadFeatureContext } from './context.js';
import { auditStrengthEvidence, checkLockAndPins, findStaleTasks } from './gates.js';
import type { FeatureRunReport, FeatureWorkflowOptions } from './types.js';

/** The state of every task in execution order. The chain audit has already proven each one exists. */
function tddEvidenceOf(state: FeatureRunState, executionOrder: readonly string[]): TaskRunState[] {
  return executionOrder.map((id) => state.tasks[id]) as TaskRunState[];
}

function refuseStaleEvidence(featureId: string, stale: readonly string[]): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Refusing completion for ${featureId}: verification evidence is stale for ` +
        `tasks [${stale.join(', ')}] — it was recorded against an older tree state ` +
        `and the relevant files changed after the final check (or the record carries no ` +
        `diff fingerprint). Re-run the task's red/green/refactor chain against the current ` +
        `files (SPEC §9.4).`,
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
    return !task || task.phase !== 'completed' || !hasCompleteChain(task.records, hasRedException(task));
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
 * Test-strength gate (ADR-0022, enforce mode only: warn never blocks) and review gate (profile
 * `review.required`). Returns the first refusal, or null.
 */
async function refuseUnclearedGates(
  opts: FeatureWorkflowOptions,
  profile: ProjectProfile,
  state: FeatureRunState,
  executionOrder: readonly string[],
): Promise<Result<never> | null> {
  const strengthSettings = profile.verification?.strength;
  if (strengthSettings?.enabled && strengthSettings.gateMode === 'enforce') {
    const audit = auditStrengthEvidence(tddEvidenceOf(state, executionOrder), strengthSettings);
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
  return null;
}

/**
 * Journals the completion event. A dry run journals its own status ('dry-run'): every check is skipped
 * by design, so the rollup is not a failure that never ran (WF-07). `reportStatus` keeps the honest rollup.
 */
async function journalFinalized(
  opts: FeatureWorkflowOptions,
  verification: VerificationReport,
  finalStatus: 'passed' | 'failed',
): Promise<void> {
  const isDryRun = opts.dryRun ?? false;
  await journal(opts.projectRoot, {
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

export async function finalizeFeatureRun(opts: FeatureWorkflowOptions): Promise<Result<FeatureRunReport>> {
  const start = Date.now();
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  const ctxRes = await loadFeatureContext(opts);
  if (!ctxRes.ok) return ctxRes;
  const { profile, spec, plan, executionOrder } = ctxRes.value;

  // Criteria lock (PORT-1, ADR-0033) then control pins (B-01): completion certifies evidence against the
  // criteria locked at grooming, and the plan, spec and profile pinned at start.
  const lockRefusal = await checkLockAndPins(opts.projectRoot, opts.featureId, plan);
  if (lockRefusal) return lockRefusal;

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return tddEvidenceMissing(opts.featureId, executionOrder);
  const state = stateRes.value;

  const evidenceRefusal = await refuseUnprovenEvidence(opts, plan, state, executionOrder);
  if (evidenceRefusal) return evidenceRefusal;
  const gateRefusal = await refuseUnclearedGates(opts, profile, state, executionOrder);
  if (gateRefusal) return gateRefusal;

  const runner = new ProcessVerificationRunner();
  const verifyRes = await runner.run(profile, {
    cwd: opts.projectRoot,
    dryRun: opts.dryRun ?? false,
  });
  if (!verifyRes.ok) return verifyRes;
  const verification = verifyRes.value;

  const finalStatus = verification.status === 'passed' ? 'passed' : 'failed';
  await journalFinalized(opts, verification, finalStatus);

  return {
    ok: true,
    value: {
      featureId: opts.featureId,
      status: finalStatus,
      spec,
      plan,
      tasksExecuted: [...executionOrder],
      tddEvidence: tddEvidenceOf(state, executionOrder),
      verification,
      durationMs: Date.now() - start,
    },
  };
}

/**
 * One-shot entry point. This is an AUDIT, not a simulation: it refuses to report success without a
 * persisted, complete TDD evidence chain for every task in the plan's execution order.
 */
export async function runFeatureWorkflow(opts: FeatureWorkflowOptions): Promise<Result<FeatureRunReport>> {
  return finalizeFeatureRun(opts);
}
