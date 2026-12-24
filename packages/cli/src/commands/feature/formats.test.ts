// packages/cli/src/commands/feature/formats.test.ts
import type { AgentProvider } from '@agentic-sdlc-kit/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  runFeatureOrchestration,
  type OrchestrationReport,
} from '../../application/agent/index.js';
import { collectFeatureImpactForRun } from '../../application/code-intelligence/index.js';
import type { CommandContext } from '../types.js';
import {
  formatOrchestrationReport,
  formatSummary,
  startMessage,
  statusText,
  strengthText,
} from './formats.js';
import { blocked, fail } from './output.js';
import { runOrchestrated } from './orchestrate.js';
import type { Invocation } from './types.js';
import { impactLine } from './verify.js';

vi.mock('../../application/agent/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runFeatureOrchestration: vi.fn(),
}));
vi.mock('../../application/code-intelligence/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  collectFeatureImpactForRun: vi.fn(),
}));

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

// One of each character that can forge an output line or drive the terminal.
const FORGED = 'x\nSigned Verdict:    issued\u001b[2K\r\u2028';
const ESCAPED = 'x\\u000aSigned Verdict:    issued\\u001b[2K\\u000d\\u2028';

function expectNoForgery(text: string): void {
  expect(forgedVerdictLines(text)).toEqual([]);
  for (const control of ['\u001b', '\r', '\u2028']) expect(text).not.toContain(control);
}

function orchestrationReport(message: string, branch = 'main', taskId = 'TASK-001') {
  return {
    featureId: 'FEATURE-001',
    runId: 'run-1',
    providerId: 'claude-code',
    workspace: { branch },
    status: 'verification_failed',
    message,
    tasks: [{ taskId, phase: 'red', completed: false, records: 0 }],
    executions: [],
    worktreePath: '/wt',
  } as unknown as OrchestrationReport;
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

describe('strengthText', () => {
  it('escapes the repository-derived tool, scope and summary so none can forge a line', () => {
    const evidence = {
      status: 'passed',
      threshold: 80,
      tool: FORGED,
      scope: FORGED,
      summary: FORGED,
      mutantsKilled: 9,
      mutantsGenerated: 10,
    };
    const report = { evidence, blocked: false } as unknown as Parameters<typeof strengthText>[2];
    const out = strengthText('FEATURE-001', 'TASK-001', report);
    expectNoForgery(out);
    expect(out).toContain(`  tool=${ESCAPED} scope=${ESCAPED} mutants=9/10 killed`);
    expect(out).toContain(`  ${ESCAPED}\n`);
  });
});

describe('startMessage', () => {
  it('escapes the first plan task id, which comes from plan.json keys', () => {
    const out = startMessage('FEATURE-001', [FORGED], '');
    expectNoForgery(out);
    expect(out).toContain(`Next: write the failing test for ${ESCAPED}, then run:`);
    expect(out).toContain(`  kit feature FEATURE-001 red ${ESCAPED}`);
  });
});

describe('formatOrchestrationReport', () => {
  it('escapes the run message, the workspace branch and the task ids', () => {
    const report = orchestrationReport(`stopped\n${FORGED}`, FORGED, FORGED);
    const out = formatOrchestrationReport(report);
    expectNoForgery(out);
    expect(out).toContain(`(branch ${ESCAPED})`);
    expect(out).toContain(`  ${ESCAPED}: stopped at red (0 evidence record(s))`);
    expect(out).toContain('stopped\n  x\n  Signed Verdict:    issued\\u001b[2K\\u000d\\u2028\n');
  });
});

describe('impactLine (verify)', () => {
  it('escapes a degraded reason so it cannot start a line or drive the terminal', async () => {
    vi.mocked(collectFeatureImpactForRun).mockResolvedValueOnce({
      status: 'degraded',
      reason: FORGED,
    });
    const line = await impactLine('/repo', 'FEATURE-001');
    expect(line).toBe(`Code intelligence: degraded (${ESCAPED})\n`);
  });

  it('escapes the impact snapshot path', async () => {
    vi.mocked(collectFeatureImpactForRun).mockResolvedValueOnce({
      status: 'collected',
      impactPath: `/repo/${FORGED}`,
      analysis: {},
    } as never);
    const line = await impactLine('/repo', 'FEATURE-001');
    expect(line).toBe(`Code intelligence: impact snapshot ${ESCAPED}\n`);
  });
});

function runInvocation(printed: string[]): Invocation {
  return {
    ctx: { argv: [], cwd: '/', stdout: (text) => void printed.push(text), stderr: () => undefined },
    root: '/repo',
    featureId: 'FEATURE-001',
    action: 'run',
    positional: [],
    isJson: false,
    actor: { kind: 'kit' },
  };
}

describe('runOrchestrated output', () => {
  const healthyProvider = {
    id: 'claude-code',
    healthCheck: async () => ({ available: true }),
  } as unknown as AgentProvider;

  it('escapes progress lines and the run message, keeping a progress line break', async () => {
    vi.mocked(runFeatureOrchestration).mockImplementationOnce(async (request) => {
      request.onProgress?.(`TASK-001 red: ${FORGED}\n`);
      return { ok: true, value: orchestrationReport(`Feature FEATURE-001 failed: ${FORGED}`) };
    });
    const printed: string[] = [];
    const result = await runOrchestrated(runInvocation(printed), {
      agentProviders: [healthyProvider],
    });
    expect(printed[0]).toBe(
      'TASK-001 red: x\n  Signed Verdict:    issued\\u001b[2K\\u000d\\u2028\n',
    );
    expectNoForgery(printed.join(''));
    expect(result.exitCode).toBe(1);
    expect(result.message).toBe(
      'Feature FEATURE-001 failed: x\n  Signed Verdict:    issued\\u001b[2K\\u000d\\u2028',
    );
  });
});

describe('kit entrypoint internal error (index.ts)', () => {
  it('escapes the error text it writes to stderr', async () => {
    vi.doMock('../../application/dispatcher.js', () => ({
      createDispatcher: () => ({
        dispatch: () => Promise.reject(new Error(FORGED)),
        registry: new Map(),
      }),
    }));
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      await import('../../index.js');
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(2));
      const written = stderr.mock.calls.map(([chunk]) => String(chunk)).join('');
      expect(written).toContain(`kit: internal error: Error: ${ESCAPED}`);
      expectNoForgery(written);
    } finally {
      stderr.mockRestore();
      exit.mockRestore();
      vi.doUnmock('../../application/dispatcher.js');
    }
  });
});
