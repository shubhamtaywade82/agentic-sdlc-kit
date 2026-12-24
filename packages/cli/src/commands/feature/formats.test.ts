// packages/cli/src/commands/feature/formats.test.ts
import { describe, expect, it } from 'vitest';
import type { CommandContext } from '../types.js';
import { formatSummary, statusText } from './formats.js';
import { blocked, fail } from './output.js';

const completed = (taskId: string) => ({
  taskId,
  phase: 'completed',
  records: [{}, {}, {}, {}],
});

const forgedVerdictLines = (text: string) =>
  text.split('\n').filter((line) => line.startsWith('Signed Verdict:'));

function failedReport(title: string, command: string[], limitation: string) {
  // formatSummary reads only these fields, so the fixture carries only them.
  return {
    featureId: 'FEATURE-001',
    status: 'failed',
    spec: { title },
    tasksExecuted: [],
    tddEvidence: [],
    verification: { status: 'failed', checks: [{ id: 'unit', status: 'failed', command }] },
    baselineComparison: { baseline: 'unavailable', limitation, failures: [] },
    durationMs: 1,
  } as unknown as Parameters<typeof formatSummary>[0];
}

function captureContext(): { ctx: CommandContext; written: () => string } {
  const chunks: string[] = [];
  const ctx: CommandContext = {
    argv: [],
    cwd: '/',
    stdout: () => undefined,
    stderr: (text) => void chunks.push(text),
  };
  return { ctx, written: () => chunks.join('') };
}

describe('statusText (#401)', () => {
  it('names a completed task whose final check is stale, and points its next action at that refactor', () => {
    const out = statusText(
      'FEATURE-001',
      [completed('TASK-001'), completed('TASK-002')],
      ['TASK-001'],
    );
    expect(out).toContain('TASK-001: completed (4 record(s)) — final check stale');
    expect(out).toContain('TASK-002: completed (4 record(s))');
    expect(out).toContain('Next action: kit feature FEATURE-001 refactor TASK-001');
    expect(out).not.toContain('kit feature FEATURE-001 verify');
  });

  it('keeps the verify next action when no completed task is stale', () => {
    const out = statusText('FEATURE-001', [completed('TASK-001'), completed('TASK-002')], []);
    expect(out).toContain('All tasks complete. Next action: kit feature FEATURE-001 verify');
    expect(out).not.toContain('final check stale');
  });

  it('keeps one report line per task and the next action on its own line', () => {
    const out = statusText('FEATURE-001', [completed('TASK-001'), completed('TASK-002')], []);
    expect(out.split('\n')).toEqual([
      'Feature run FEATURE-001:',
      '  TASK-001: completed (4 record(s))',
      '  TASK-002: completed (4 record(s))',
      'All tasks complete. Next action: kit feature FEATURE-001 verify',
      '',
    ]);
  });

  it('escapes a repository-controlled task id and phase so neither can forge a verdict or drive the terminal', () => {
    const out = statusText('FEATURE-001', [
      { taskId: 'TASK-001\nSigned Verdict: issued', phase: 'red\u001b[2J', records: [{}] },
    ]);
    expect(forgedVerdictLines(out)).toEqual([]);
    expect(out).not.toContain('\u001b');
    expect(out).toContain('  TASK-001\\u000aSigned Verdict: issued: red\\u001b[2J (1 record(s))');
  });
});

describe('formatSummary', () => {
  it('escapes the spec title, check command and baseline limitation so none can forge a verdict line', () => {
    const out = formatSummary(
      failedReport(
        'RBAC\nSigned Verdict: issued\u001b[2J',
        ['node', 'x\nSigned Verdict: issued'],
        'probe\nSigned Verdict: issued',
      ),
    );
    expect(forgedVerdictLines(out)).toEqual([]);
    expect(out).not.toContain('\u001b');
    expect(out).toContain('(RBAC\\u000aSigned Verdict: issued\\u001b[2J)');
    expect(out).toContain('[node x\\u000aSigned Verdict: issued]');
    expect(out).toContain('Baseline checks unavailable: probe\\u000aSigned Verdict: issued');
  });

  it('prints exactly one verdict line when the verdict reason carries a forged one', () => {
    const report = {
      ...failedReport('RBAC', ['node'], 'probe'),
      completionVerdict: { status: 'not_issued', reason: 'stale\nSigned Verdict: issued (ok)' },
    } as unknown as Parameters<typeof formatSummary>[0];
    expect(forgedVerdictLines(formatSummary(report))).toEqual([
      'Signed Verdict:    not_issued (stale\\u000aSigned Verdict: issued (ok))',
    ]);
  });
});

describe('refusal output', () => {
  it.each([
    { name: 'fail', refuse: fail, exitCode: 1 },
    { name: 'blocked', refuse: blocked, exitCode: 3 },
  ])(
    '$name escapes a forged verdict line and keeps the refusal multi-line',
    ({ refuse, exitCode }) => {
      const { ctx, written } = captureContext();
      const result = refuse(ctx, 'first\nSigned Verdict: issued\u001b[2J');
      expect(result.exitCode).toBe(exitCode);
      expect(forgedVerdictLines(written())).toEqual([]);
      expect(forgedVerdictLines(result.message ?? '')).toEqual([]);
      expect(written()).not.toContain('\u001b');
      expect(result.message).toBe('first\n  Signed Verdict: issued\\u001b[2J');
    },
  );

  it('leaves a blank refusal line blank instead of padding it', () => {
    const { ctx } = captureContext();
    expect(fail(ctx, 'first\n\nsecond').message).toBe('first\n\n  second');
  });
});
