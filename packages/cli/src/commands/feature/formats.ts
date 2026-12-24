// packages/cli/src/commands/feature/formats.ts
//
// Human-readable text for the feature command's results. Pure functions: each
// takes a report and returns the text, so the wording lives in one place.

import { checkKey, type BaselineComparison, type FeatureRunReport } from '@agentic-sdlc-kit/core';
import type { OrchestrationReport } from '../../application/agent/index.js';
import { escapeControls } from '../../output/index.js';
import { printable } from './output.js';
import type { Phase, StrengthReport } from './types.js';

export function formatPhaseMessage(featureId: string, rawTaskId: string, phase: Phase): string {
  const taskId = escapeControls(rawTaskId);
  if (phase === 'red') {
    return [
      `${taskId} red recorded: verification failed as expected.`,
      `Next: implement ${taskId} minimally, then run:`,
      `  kit feature ${featureId} green ${taskId}`,
      '',
    ].join('\n');
  }
  if (phase === 'green') {
    return [
      `${taskId} green recorded: verification passed.`,
      `Next: refactor ${taskId} if needed, then run:`,
      `  kit feature ${featureId} refactor ${taskId}`,
      '',
    ].join('\n');
  }
  return [
    `${taskId} completed (red -> green -> refactor recorded).`,
    'Continue with the next task, or run `verify` when all tasks are done:',
    `  kit feature ${featureId} verify`,
    '',
  ].join('\n');
}

/** The `start` message: the task count, the optional criteria-lock line, and the first red step. */
export function startMessage(featureId: string, taskIds: string[], lockLine: string): string {
  const first = escapeControls(taskIds[0] ?? 'none');
  const lines = [`TDD run started for ${featureId} (${taskIds.length} task(s)).`];
  if (lockLine) lines.push(lockLine);
  lines.push(
    `Next: write the failing test for ${first}, then run:`,
    `  kit feature ${featureId} red ${first}`,
    '',
  );
  return lines.join('\n');
}

/**
 * The `status` text: one line per task, then the next action. A completed task whose final check is stale
 * (#401) is marked, and its refactor check is the next action, because verify would only refuse it.
 */
export function statusText(
  featureId: string,
  tasks: ReadonlyArray<{ readonly taskId: string; readonly phase: string; readonly records: ReadonlyArray<unknown> }>,
  staleTaskIds: readonly string[] = [],
): string {
  const lines = [`Feature run ${featureId}:`];
  for (const task of tasks) {
    const stale = staleTaskIds.includes(task.taskId) ? ' — final check stale' : '';
    lines.push(`  ${task.taskId}: ${task.phase} (${task.records.length} record(s))${stale}`);
  }
  const pending = tasks.find((t) => t.phase !== 'completed');
  if (pending) {
    lines.push(`Next action: kit feature ${featureId} ${pending.phase} ${pending.taskId}`);
  } else if (staleTaskIds.length > 0) {
    lines.push(`Next action: kit feature ${featureId} refactor ${staleTaskIds[0]}`);
  } else {
    lines.push(`All tasks complete. Next action: kit feature ${featureId} verify`);
  }
  return lines.map((line) => escapeControls(line)).join('\n') + '\n';
}

export function strengthText(featureId: string, taskId: string, report: StrengthReport): string {
  const e = report.evidence;
  const score = e.score !== undefined ? `${e.score}%` : 'n/a';
  return [
    `${taskId} strength ${e.status} (score ${score} vs threshold ${e.threshold}%).`,
    `  tool=${e.tool} scope=${e.scope} mutants=${e.mutantsKilled}/${e.mutantsGenerated} killed`,
    `  ${e.summary}`,
    report.blocked
      ? `Strength gate: BLOCKED (enforce) — \`kit feature ${featureId} verify\` will refuse until the suite clears ${e.threshold}%.`
      : `Strength gate: not blocking (warn mode).`,
    '',
  ]
    .map((line) => escapeControls(line))
    .join('\n');
}

function failureLines(
  report: FeatureRunReport,
  comparison: BaselineComparison | undefined,
): string[] {
  const failed = report.verification.checks.filter((c) => c.status === 'failed');
  if (failed.length === 0) return [];
  const origins = new Map(
    (comparison?.failures ?? []).map((f) => [`${f.id}|${f.command.join(' ')}`, f.origin]),
  );
  const lines = [
    'Failed checks:',
    ...failed.map((c) => {
      const origin = origins.get(checkKey(c)) ?? 'unknown';
      const cmd = c.command ? ` [${c.command.join(' ')}]` : '';
      return `  ${c.id.padEnd(12)} ${c.status.toUpperCase()} (${origin})${cmd}`;
    }),
  ];
  if (comparison?.baseline === 'recorded') {
    const preexisting = comparison.failures.filter((f) => f.origin === 'preexisting').length;
    const introduced = comparison.failures.filter((f) => f.origin === 'introduced').length;
    lines.push(`Pre-existing failures: ${preexisting}; introduced failures: ${introduced}`);
  } else if (comparison?.baseline === 'unavailable') {
    lines.push(`Baseline checks unavailable: ${comparison.limitation ?? 'unknown reason'}`);
  } else {
    lines.push(
      'Baseline checks: not recorded (failed checks cannot be classified as pre-existing)',
    );
  }
  return lines;
}

/** Absent on a dry run, which never issues a verdict. */
function signedVerdictLine({ completionVerdict }: FeatureRunReport): string[] {
  if (completionVerdict === undefined) return [];
  return [
    `Signed Verdict:    ${completionVerdict.status} (${escapeControls(completionVerdict.reason)})`,
  ];
}

export function formatSummary(
  report: FeatureRunReport & { baselineComparison?: BaselineComparison },
): string {
  const evidence = report.tddEvidence
    .map((t) => `${t.taskId} [${t.records.map((r) => `${r.phase}:${r.status}`).join(' ')}]`)
    .join('; ');
  const lines: string[] = [
    `Feature Workflow:  ${report.featureId} (${report.spec.title})`,
    `Status:            ${report.status.toUpperCase()}`,
    `Tasks Executed:    ${report.tasksExecuted.length} tasks (${report.tasksExecuted.join(', ')})`,
    `TDD Evidence:      ${evidence}`,
    `Verification:      ${report.verification.status.toUpperCase()} (${report.verification.checks.length} checks)`,
    ...failureLines(report, report.baselineComparison),
    ...signedVerdictLine(report),
    `Total Duration:    ${report.durationMs}ms`,
  ];
  return lines.map((line) => escapeControls(line)).join('\n') + '\n';
}

export function formatOrchestrationReport(report: OrchestrationReport): string {
  const lines: string[] = [
    `Feature Orchestration: ${report.featureId} (run ${report.runId}, provider ${report.providerId})`,
    `Status:               ${report.status.toUpperCase()}`,
    `Workspace:            ${report.worktreePath} (branch ${report.workspace.branch ?? 'n/a'})`,
  ];
  for (const t of report.tasks) {
    lines.push(
      `  ${t.taskId}: ${t.completed ? 'completed' : `stopped at ${t.phase}`} (${t.records} evidence record(s))`,
    );
  }
  lines.push(`Executions: ${report.executions.length} agent execution(s)`);
  for (const e of report.executions) {
    lines.push(`  ${e.executionId}: ${e.outcome}`);
  }
  if (report.verification) {
    lines.push(
      `Final verification:   ${report.verification.status.toUpperCase()} (${report.verification.checks.length} checks)`,
    );
  }
  // Refusal messages span lines by design (a criteria list), so they keep their breaks.
  const message = printable(report.message);
  return [...lines.map((line) => escapeControls(line)), message].join('\n') + '\n';
}
