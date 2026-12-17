// packages/core/src/verification/stop-gate/checks.ts
//
// Runs the planned checks sequentially through the shared bounded,
// argv-array, shell:false runner. A runner-level error aborts the run.

import { type Result } from '@agentic-sdlc-kit/contracts';
import { ProcessVerificationRunner, type ProcessResult } from '../process-runner.js';
import { capOutput, sha256 } from './digest.js';
import type { PlannedCommand } from './plan.js';
import type { StopGateCheckResult } from './types.js';

function toCheckResult(plan: PlannedCommand, value: ProcessResult): StopGateCheckResult {
  return {
    category: plan.category,
    command: plan.command,
    exitCode: value.exitCode,
    output: value.output,
    passed: value.exitCode === 0 && value.classification === null,
    digest: sha256(capOutput(value.output)),
  };
}

/** Run every planned command in order; stop at the first runner error. */
export async function runPlannedChecks(
  planned: readonly PlannedCommand[],
  projectRoot: string,
  timeoutMs: number | undefined,
): Promise<Result<StopGateCheckResult[]>> {
  const runner = new ProcessVerificationRunner();
  const checks: StopGateCheckResult[] = [];
  for (const plan of planned) {
    const res = await runner.runCommand(plan.command, {
      cwd: projectRoot,
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    if (!res.ok) return { ok: false, error: res.error };
    checks.push(toCheckResult(plan, res.value));
  }
  return { ok: true, value: checks };
}
