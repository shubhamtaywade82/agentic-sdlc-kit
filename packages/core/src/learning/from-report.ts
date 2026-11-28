// packages/core/src/learning/from-report.ts
//
// The learning event for one `kit verify` run (platform roadmap Phase 6). Built only from the
// report's identifiers, statuses and counts. It never reads source, output or messages.

import type { LearningEvent, VerificationReport } from '@agentic-sdlc-kit/contracts';

export function learningEventFromReport(
  report: VerificationReport,
  stacks: readonly string[],
  now: Date,
): LearningEvent {
  const checks = report.checks;
  const count = (status: string): number => checks.filter((c) => c.status === status).length;
  const durationMs = checks.reduce((sum, c) => sum + (c.durationMs ?? 0), 0);
  const ruleViolations = (report.rules ?? []).flatMap((r) => r.violations.map((v) => ({ ruleId: v.ruleId, path: v.path })));
  const affectedFiles = [...new Set(ruleViolations.map((v) => v.path))].sort();
  return {
    schemaVersion: 1,
    id: `${report.runId}-verify`,
    occurredAt: now.toISOString(),
    runId: report.runId,
    taskType: 'verify',
    outcome: report.status === 'passed' ? 'passed' : report.status === 'failed' ? 'failed' : 'blocked',
    stacks: [...stacks].filter((s) => /^[a-z][a-z0-9-]*$/.test(s)),
    affectedFiles,
    ruleViolations,
    verification: { passed: count('passed'), failed: count('failed'), skipped: count('skipped') },
    durationMs,
  };
}
