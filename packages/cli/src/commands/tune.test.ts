// `kit tune` (PORT-7, ADR-0039): scorecards + proposals; the human-only
// decisions (apply/reject/keep/revert) refuse an agent host with exit 3.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { tuneCommand } from './tune.js';
import type { CommandContext } from './types.js';

const makeCtx = (argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
};

const ROOTS: string[] = [];

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

afterEach(() => {
  delete process.env['KIT_HOST'];
});

async function setupProject(runs: 'empty' | 'struggling'): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-tune-'));
  ROOTS.push(root);
  await fs.mkdir(path.join(root, '.ai-kit', 'state', 'feature-runs'), { recursive: true });
  if (runs === 'empty') return root;

  // Real journals through the real store: 3 completed struggling runs.
  const { appendJournalEvent } = await import('@agentic-sdlc-kit/core');
  for (const id of ['F-1', 'F-2', 'F-3']) {
    const state = {
      schemaVersion: 2, featureId: id, createdAt: '2026-12-12T01:00:00Z', updatedAt: '2026-12-12T01:00:00Z',
      tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'refactor', records: [] } },
    };
    await fs.writeFile(path.join(root, '.ai-kit', 'state', 'feature-runs', `${id}.json`), JSON.stringify(state, null, 2) + '\n', 'utf8');
    const events: Array<[string, Record<string, unknown>]> = [
      ['phase.rejected', { phase: 'red', classification: 'environment' }],
      ['phase.rejected', { phase: 'red', classification: 'compilation' }],
      ['phase.recorded', { phase: 'red', status: 'passed', classification: 'assertion' }],
      ['phase.failed', { phase: 'green', status: 'failed', classification: 'assertion' }],
      ['phase.failed', { phase: 'green', status: 'failed', classification: 'assertion' }],
      ['phase.recorded', { phase: 'green', status: 'passed', classification: 'assertion' }],
      ['phase.recorded', { phase: 'refactor', status: 'passed', classification: 'assertion' }],
      ['review.collected', {}],
      ['strength.recorded', { status: 'failed' }],
      ['workflow.finalized', { status: 'passed' }],
    ];
    for (const [kind, payload] of events) {
      const res = await appendJournalEvent(root, { featureId: id, taskId: 'TASK-001', kind, actor: { kind: 'kit' }, payload });
      expect(res.ok).toBe(true);
    }
  }
  return root;
}

async function proposeOne(root: string): Promise<string> {
  const ctx = makeCtx(['propose'], root);
  const res = await tuneCommand.run(ctx);
  expect(res.exitCode).toBe(0);
  const id = /(T-\d{8}-\d{3})/.exec(ctx.out.join(''))?.[1];
  expect(id).toBeDefined();
  return id as string;
}

describe('kit tune analyze / status / list / show / evaluate', () => {
  it('analyze: honest with no runs, findings after three struggling runs', async () => {
    const empty = await setupProject('empty');
    const emptyCtx = makeCtx(['analyze'], empty);
    expect((await tuneCommand.run(emptyCtx)).exitCode).toBe(0);
    expect(emptyCtx.out.join('')).toContain('completed runs analyzed: 0');

    const root = await setupProject('struggling');
    const ctx = makeCtx(['analyze'], root);
    const res = await tuneCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('completed runs analyzed: 3');
    expect(text).toContain('R-FIRST-PASS');
    expect(text).toContain('findings');
  });

  it('status and list stay honest: empty, then occupied after propose', async () => {
    const root = await setupProject('struggling');
    const emptyStatus = makeCtx(['status'], root);
    await tuneCommand.run(emptyStatus);
    expect(emptyStatus.out.join('')).toContain('0 proposed');

    const id = await proposeOne(root);
    const status = makeCtx(['status'], root);
    await tuneCommand.run(status);
    expect(status.out.join('')).toContain('3 proposed'); // the cycle cap, not 1: one per rule

    const list = makeCtx(['list'], root);
    await tuneCommand.run(list);
    expect(list.out.join('')).toContain(id);

    const show = makeCtx(['show', id], root);
    await tuneCommand.run(show);
    expect(show.out.join('')).toContain(id);

    // evaluate before any apply: nothing to evaluate
    const evalCtx = makeCtx(['evaluate'], root);
    await tuneCommand.run(evalCtx);
    expect(evalCtx.out.join('')).toContain('nothing to evaluate');
  });
});

describe('kit tune propose', () => {
  it('creates proposals and names the human decision', async () => {
    const root = await setupProject('struggling');
    const ctx = makeCtx(['propose', '--max', '1'], root);
    const res = await tuneCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('kit tune apply');
    expect(ctx.out.join('')).toContain('kit tune reject');
    expect(ctx.out.join('')).toContain('kit_tune_decide');
  });

  it('refuses a non-integer --max', async () => {
    const root = await setupProject('empty');
    const res = await tuneCommand.run(makeCtx(['propose', '--max', 'x'], root));
    expect(res.exitCode).toBe(2);
  });
});

describe('kit tune human-only decisions', () => {
  it('apply refuses an agent host (flag and env) with exit 3 before touching anything', async () => {
    const root = await setupProject('struggling');
    const id = await proposeOne(root);

    const viaFlag = await tuneCommand.run(makeCtx(['apply', id, '--by', 'claude', '--ref', 'PR #1', '--host', 'claude-code'], root));
    expect(viaFlag.exitCode).toBe(3);
    expect(viaFlag.message).toContain('HUMAN_ONLY');

    process.env['KIT_HOST'] = 'cursor';
    const viaEnv = await tuneCommand.run(makeCtx(['apply', id, '--by', 'claude', '--ref', 'PR #1'], root));
    expect(viaEnv.exitCode).toBe(3);

    // Nothing changed: still proposed.
    const list = makeCtx(['list'], root);
    await tuneCommand.run(list);
    expect(list.out.join('')).toContain(id);
    expect(list.out.join('')).toContain('proposed');
  });

  it('lets an agent reject a proposal under its own name', async () => {
    const root = await setupProject('struggling');
    const id = await proposeOne(root);
    const ctx = makeCtx(['reject', id, '--by', 'Priya', '--reason', 'too blunt', '--host', 'cursor'], root);
    expect((await tuneCommand.run(ctx)).exitCode).toBe(0);
    expect(ctx.out.join('')).toContain(`${id} -> rejected (by cursor)`);
  });

  it('apply requires --by and --ref; a human apply snapshots and says evaluate next', async () => {
    const root = await setupProject('struggling');
    const id = await proposeOne(root);

    const noBy = await tuneCommand.run(makeCtx(['apply', id, '--ref', 'PR #1'], root));
    expect(noBy.exitCode).toBe(2);
    const noRef = await tuneCommand.run(makeCtx(['apply', id, '--by', 'Priya'], root));
    expect(noRef.exitCode).toBe(1);

    const ctx = makeCtx(['apply', id, '--by', 'Priya', '--ref', 'PR #101'], root);
    const res = await tuneCommand.run(ctx);
    expect(res.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain(`${id} -> applied`);
    expect(ctx.out.join('')).toContain(`kit tune evaluate ${id}`);
  });

  it('the full human loop: apply -> evaluate -> keep; reject needs a reason', async () => {
    const root = await setupProject('struggling');
    const id = await proposeOne(root);
    await tuneCommand.run(makeCtx(['apply', id, '--by', 'Priya', '--ref', 'PR #101'], root));

    const evalCtx = makeCtx(['evaluate', id], root);
    const evalRes = await tuneCommand.run(evalCtx);
    expect(evalRes.exitCode).toBe(0);
    expect(evalCtx.out.join('')).toContain('verdict:');

    const keepCtx = makeCtx(['keep', id, '--by', 'Priya'], root);
    const keepRes = await tuneCommand.run(keepCtx);
    expect(keepRes.exitCode).toBe(0);
    expect(keepCtx.out.join('')).toContain('the change stays');

    // A second proposal to reject: reason required.
    const id2 = await (async () => {
      const ctx = makeCtx(['propose', '--max', '1'], root);
      await tuneCommand.run(ctx);
      const ids = [...ctx.out.join('').matchAll(/(T-\d{8}-\d{3})/g)].map((m) => m[1]);
      expect(ids.length).toBeGreaterThan(0);
      return ids[0] as string;
    })();
    const noReason = await tuneCommand.run(makeCtx(['reject', id2, '--by', 'Priya'], root));
    expect(noReason.exitCode).toBe(1);
    const rejCtx = makeCtx(['reject', id2, '--by', 'Priya', '--reason', 'not worth it'], root);
    expect((await tuneCommand.run(rejCtx)).exitCode).toBe(0);
    expect(rejCtx.out.join('')).toContain('rejected');
  });
});

describe('kit tune help', () => {
  it('prints usage on --help, exit 2 with no subcommand', async () => {
    const root = await setupProject('empty');
    const help = makeCtx(['--help'], root);
    expect((await tuneCommand.run(help)).exitCode).toBe(0);
    expect(help.out.join('')).toContain('Usage: kit tune');
    expect((await tuneCommand.run(makeCtx([], root))).exitCode).toBe(2);
  });
});
