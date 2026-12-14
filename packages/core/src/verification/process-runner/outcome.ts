// packages/core/src/verification/process-runner/outcome.ts
// Translation from the process layer's RunOutcome into the runner's CommandOutcome and ProcessResult.

import { classifyFailure } from '../classification.js';
import type { RunOutcome } from '../process-run.js';
import type { CommandOutcome, ProcessResult } from './types.js';

export function toProcessResult(outcome: CommandOutcome): ProcessResult {
  if (outcome.status === 'passed') {
    return {
      exitCode: outcome.exitCode,
      output: outcome.output,
      durationMs: outcome.durationMs,
      truncated: outcome.truncated,
      timedOut: outcome.timedOut,
      classification: null,
      reason: 'command exited 0',
    };
  }
  const { classification, reason } = classifyFailure({
    exitCode: outcome.exitCode,
    output: outcome.output,
    timedOut: outcome.timedOut,
    ...(outcome.spawnError ? { spawnError: outcome.spawnError } : {}),
  });
  return {
    exitCode: outcome.exitCode,
    output: outcome.output,
    durationMs: outcome.durationMs,
    truncated: outcome.truncated,
    timedOut: outcome.timedOut,
    ...(outcome.spawnError ? { spawnError: outcome.spawnError } : {}),
    classification,
    reason,
  };
}

// Says whether the group was confirmed gone; a claim of a clean tree kill needs proof.
const TERMINATION_NOTE = {
  'group-terminated': 'process group terminated',
  'termination-unconfirmed': 'termination not confirmed',
} as const;

function spawnFailureOutcome(run: RunOutcome, spawnError: string): CommandOutcome {
  return {
    status: 'failed',
    exitCode: 1,
    durationMs: run.durationMs,
    output: spawnError,
    truncated: false,
    timedOut: false,
    spawnError,
  };
}

function timeoutOutcome(run: RunOutcome): CommandOutcome {
  const combined = `${run.stdout}\n${run.stderr}`.trim();
  const suffix = run.truncated ? '\n[output truncated: exceeded maxOutputBytes]' : '';
  const note = run.termination === null ? '' : `\n[${TERMINATION_NOTE[run.termination]}]`;
  return {
    status: 'failed',
    exitCode: 124,
    durationMs: run.durationMs,
    output: `Timed out: ${combined}${suffix}${note}`,
    truncated: run.truncated,
    timedOut: true,
  };
}

export function toCommandOutcome(run: RunOutcome): CommandOutcome {
  if (run.spawnError !== undefined) return spawnFailureOutcome(run, run.spawnError);
  if (run.timedOut) return timeoutOutcome(run);
  const combined = `${run.stdout}\n${run.stderr}`.trim();
  const suffix = run.truncated ? '\n[output truncated: exceeded maxOutputBytes]' : '';
  return {
    status: run.exitCode === 0 ? 'passed' : 'failed',
    exitCode: run.exitCode,
    durationMs: run.durationMs,
    output: `${combined}${suffix}`,
    truncated: run.truncated,
    timedOut: false,
  };
}
