// packages/core/src/workflows/feature-workflow/tdd-phase/task-attempt.ts
//
// Runs one task's own verification command and binds the verdict to the tree state.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../../../planning/parser.js';
import { ProcessVerificationRunner } from '../../../verification/process-runner.js';
import { featurePlanDir } from '../context.js';
import { bindEvidence, evidenceFromProcessResult, evidenceIdOf, type EvidenceBinding } from '../evidence.js';
import type { TddPhaseRequest } from '../types.js';
import type { PhaseAttempt, PhaseTarget, VerifiableTask } from './shapes.js';

/**
 * The phase gate verifies the TASK'S OWN verification command, not the whole project profile
 * (ADR-0018 P1: task-scoped Red evidence). The plan is the authority for what that command is; a
 * plan we cannot load, or a task missing from it, fails closed.
 */
export async function loadVerifiableTask(opts: TddPhaseRequest): Promise<Result<VerifiableTask>> {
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
export async function runAttempt(opts: TddPhaseRequest, task: VerifiableTask): Promise<Result<PhaseAttempt>> {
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
 * SPEC T1.4: bind the verdict to the change it judged. Computed AFTER the command so the stamp
 * describes the files as they stood when the check finished.
 */
export async function bindAttempt(
  opts: TddPhaseRequest,
  target: PhaseTarget,
  verifiable: VerifiableTask,
): Promise<Result<EvidenceBinding>> {
  return bindEvidence(opts.projectRoot, opts.featureId, verifiable.likelyFiles, target.task.records.length);
}
