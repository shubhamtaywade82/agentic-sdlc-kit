// packages/core/src/workflows/feature-workflow/tdd-phase/full-profile.ts
//
// KIT-024: the full project profile as phase evidence — the Baseline of a refactor story, and its
// post-refactor check (ADR-0041). The verdict is bound to the tree state like a task-scoped attempt,
// so the completion chain and the freshness gate judge it the same way.

import { createHash } from 'node:crypto';
import type { ImplementationPlan, Result, VerificationReport } from '@agentic-sdlc-kit/contracts';
import { TddSession, type TddStepVerification } from '../../../tdd/cycle.js';
import { ProcessVerificationRunner } from '../../../verification/process-runner.js';
import { saveFeatureRunState, type FeatureRunState } from '../../tdd-run-store.js';
import { bindEvidence, type EvidenceBinding } from '../evidence.js';
import { journal, loadProfile } from '../context.js';
import type { TddPhaseRequest } from '../types.js';
import type { AdvanceOutcome, PhaseTarget, PlannedTask } from './shapes.js';

/** Where the project profile lives, as the journal names it (the control pins digest the same file). */
const PROFILE_PATH = '.ai-kit/project.yml';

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

/** The normalized verdict of one full-profile run: what the phase invariant and the journal read. */
function profileVerdict(taskId: string, report: VerificationReport) {
  const status: 'passed' | 'failed' = report.status === 'passed' ? 'passed' : 'failed';
  const command = flattenedProfileCommand(report);
  const failedChecks = report.checks.filter((c) => c.status !== 'passed').map((c) => c.id);
  const verification: TddStepVerification = {
    taskId,
    command,
    classification: status === 'passed' ? null : 'unclassified',
    reason:
      status === 'passed'
        ? 'full profile passed'
        : `full profile ${report.status}${failedChecks.length > 0 ? `: ${failedChecks.join(', ')}` : ''}`,
  };
  return {
    status,
    verification,
    evidence: profileEvidenceOf(report),
    evidenceId: profileEvidenceIdOf(command, report),
    profile: { path: PROFILE_PATH, commands: report.checks.map((c) => c.command ?? []) },
  };
}

type ProfileVerdict = ReturnType<typeof profileVerdict>;

/** Runs the full project profile under the request timeout. A load or runner error is returned as is. */
async function runProfile(opts: TddPhaseRequest): Promise<Result<VerificationReport>> {
  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;
  const runner = new ProcessVerificationRunner();
  return runner.run(profileRes.value, {
    cwd: opts.projectRoot,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
  });
}

interface ProfileRecord {
  readonly verdict: ProfileVerdict;
  readonly binding: EvidenceBinding;
  readonly advanced: AdvanceOutcome;
  readonly advancedTo: ReturnType<TddSession['getCurrentPhase']> | null;
}

async function journalProfileAttempt(opts: TddPhaseRequest, record: ProfileRecord): Promise<void> {
  const { verdict, binding, advanced, advancedTo } = record;
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: advanced.ok ? 'phase.recorded' : 'phase.failed',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      phase: opts.phase,
      status: verdict.status,
      classification: verdict.verification.classification,
      advancedTo,
      evidence: verdict.evidence,
      evidenceId: verdict.evidenceId,
      verification: verdict.verification,
      headSha: binding.headSha,
      diffFingerprint: binding.diffFingerprint,
      profile: verdict.profile,
    },
  });
}

/** Binds the verdict to the tree, advances or holds the phase, persists the run, and journals the attempt. */
async function recordProfileAttempt(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  planned: PlannedTask,
  verdict: ProfileVerdict,
): Promise<Result<FeatureRunState>> {
  const binding = await bindEvidence(opts.projectRoot, opts.featureId, planned.likelyFiles, target.task.records.length);
  if (!binding.ok) return binding;

  const session = new TddSession(opts.taskId, { phase: target.task.phase, records: target.task.records });
  const advanced = session.advance({
    status: verdict.status,
    evidence: verdict.evidence,
    verification: verdict.verification,
    binding: binding.value,
  });
  target.task.phase = session.getCurrentPhase();
  target.task.records = [...session.getHistory()];
  target.state.updatedAt = new Date().toISOString();
  await saveFeatureRunState(opts.projectRoot, target.state);
  await journalProfileAttempt(opts, {
    verdict,
    binding: binding.value,
    advanced,
    advancedTo: advanced.ok ? session.getCurrentPhase() : null,
  });
  if (!advanced.ok) return { ok: false, error: advanced.error };
  return { ok: true, value: target.state };
}

/**
 * The full profile as phase evidence. A failed run is persisted and journaled as `phase.failed`;
 * the phase does not move.
 */
export async function runFullProfilePhase(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  planned: PlannedTask,
): Promise<Result<FeatureRunState>> {
  const runRes = await runProfile(opts);
  if (!runRes.ok) return runRes;
  return recordProfileAttempt(opts, target, planned, profileVerdict(opts.taskId, runRes.value));
}

/** ADR-0041: a refactor story's refactor phase is post-verification, judged by the full profile. */
export function isFullProfilePhase(phase: TddPhaseRequest['phase'], plan: ImplementationPlan): boolean {
  return phase === 'baseline' || (phase === 'refactor' && plan.storyKind === 'refactor');
}
