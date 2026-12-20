// packages/core/src/verification/stop-gate/feedback.ts
//
// The one-message feedback the model receives when the gate stops it.

import { capOutput } from './digest.js';
import { STOP_GATE_MAX_ATTEMPTS, type StopGateCheckResult, type StopGateOutcome } from './types.js';

function plural(count: number, noun: string): string {
  return `${noun}${count === 1 ? '' : 's'}`;
}

function passedFeedback(outcome: StopGateOutcome): string {
  const n = outcome.checks.length;
  const lines = [
    `kit stop-gate: PASSED — test/lint/typecheck are green (${n} ${plural(n, 'command')}).`,
  ];
  if (outcome.progress !== null)
    lines.push(`This run is a different state from the last (progress).`);
  return lines.join('\n');
}

function stuckLines(outcome: StopGateOutcome): string[] {
  const lines = [
    `The failing output is IDENTICAL to the previous attempt (${outcome.attempts} in a row): repeating the same change did not work — try a different approach.`,
  ];
  if (outcome.attempts >= STOP_GATE_MAX_ATTEMPTS) {
    lines.push(
      `${outcome.attempts} identical failures in a row: stop retrying, summarize what you tried, and ask a human for direction.`,
    );
  }
  return lines;
}

function progressLines(outcome: StopGateOutcome): string[] {
  switch (outcome.progress) {
    case 'stuck':
      return stuckLines(outcome);
    case 'regressed':
      return [
        'The previous attempt PASSED these checks: this change regressed them — revisit the latest edits.',
      ];
    case 'progress':
      return ['The failing output CHANGED since the last attempt: the failure moved — keep going.'];
    case 'first':
      return ['First recorded attempt against this tree.'];
    default:
      return [];
  }
}

/** One failing check: its argv, exit code, and the capped tail of its output. */
function checkBlock(check: StopGateCheckResult): string {
  const head = `── ${check.category}: ${check.command.join(' ')} (exit ${check.exitCode ?? 'n/a'})`;
  const tail = capOutput(check.output);
  return tail ? `${head}\n${tail}` : head;
}

function failingFeedback(outcome: StopGateOutcome): string {
  const failing = outcome.checks.filter((c) => !c.passed);
  const n = outcome.checks.length;
  const lines = [
    `kit stop-gate: ${failing.length} of ${n} ${plural(n, 'check')} still failing — the work is not done; continue and fix them.`,
    ...progressLines(outcome),
  ];
  for (const check of failing) lines.push(checkBlock(check));
  return lines.join('\n');
}

/**
 * Compose the one-message feedback: the verdict line, then the capped
 * last slice of each failing check's output. The message names the
 * commands by their argv, so the model can re-run exactly what failed.
 */
function preexistingFeedback(outcome: StopGateOutcome): string {
  const failing = outcome.checks.filter((c) => !c.passed);
  const names = failing.map((c) => c.category).join(', ');
  return [
    `kit stop-gate: ${names} already failed on the tree this session started from; this session added no new failing category, so the stop stands.`,
    'Mention the pre-existing failures in your summary; fix them only if the task asks for it.',
  ].join('\n');
}

export function formatStopGateFeedback(outcome: StopGateOutcome): string {
  if (outcome.verdict === 'skipped') return '';
  if (outcome.verdict === 'preexisting') return preexistingFeedback(outcome);
  if (outcome.verdict === 'passed') return passedFeedback(outcome);
  return failingFeedback(outcome);
}
