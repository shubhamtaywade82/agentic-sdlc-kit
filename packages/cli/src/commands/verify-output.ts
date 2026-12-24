// packages/cli/src/commands/verify-output.ts
//
// #403: what a failed verification step leaves behind. The report prints the end of the failing output, so the
// failing test is named at once. The same output is written to a log under the state directory, because the
// next run replaces last-verify.json and would otherwise take the failure with it.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { VerificationReport } from '@agentic-sdlc-kit/contracts';
import { assertSafeIdSegment, kitStateRoot } from '@agentic-sdlc-kit/core';

type VerificationCheck = VerificationReport['checks'][number];

/** Lines of a failed step's output shown in the report. The log keeps the whole retained tail. */
const REPORT_TAIL_LINES = 40;

/** The retained output of a failed check, or undefined when it has none (passed, skipped, or no output). */
function failedOutput(check: VerificationCheck): string | undefined {
  if (check.status === 'passed' || check.status === 'skipped') return undefined;
  return check.evidence?.at(-1);
}

/** Writes each failed check's retained output to the verify-failures folder. Returns the log path by check index. */
export async function writeFailureLogs(
  projectRoot: string,
  report: VerificationReport,
): Promise<Map<number, string>> {
  assertSafeIdSegment(report.runId, 'run id');
  const logs = new Map<number, string>();
  const dir = path.join(kitStateRoot(projectRoot), 'state', 'verify-failures');
  for (const [index, check] of report.checks.entries()) {
    const output = failedOutput(check);
    if (output === undefined) continue;
    const file = path.join(dir, `${report.runId}-${index}-${check.id}.log`);
    try {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(file, output.endsWith('\n') ? output : `${output}\n`, 'utf8');
      logs.set(index, file);
    } catch {
      // The log is a convenience. A failed write must not change this run's verdict.
    }
  }
  return logs;
}

/** The report lines for one check. A failed check names its log and shows the end of its output. */
export function checkReportLines(check: VerificationCheck, log: string | undefined): string[] {
  const dur = check.durationMs !== undefined ? ` (${check.durationMs}ms)` : '';
  const cmdStr = check.command ? ` [${check.command.join(' ')}]` : '';
  const lines = [`  - ${check.id.padEnd(12)} ${check.status.toUpperCase()}${dur}${cmdStr}`];
  if (log === undefined) return lines;
  lines.push(`    log: ${log}`);
  const output = (failedOutput(check) ?? '').split('\n').filter((line) => line.length > 0);
  for (const line of output.slice(-REPORT_TAIL_LINES)) lines.push(`      | ${line}`);
  return lines;
}
