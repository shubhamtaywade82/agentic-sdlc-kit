// `kit red-exception` through the dispatcher: the line a user types to approve a Red exception where the
// host cannot show Kit's form. No agent may run it, not even with a host approval.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureRunPath, loadFeatureRunState, mintHookApprovalToken, readJournal } from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { createDispatcher } from '../application/dispatcher.js';
import { redExceptionCommand } from './red-exception.js';

const LINE = ['red-exception', 'FEATURE-001', 'TASK-001', '--by', 'Asha', '--reason', 'legacy module has no tests'];

describe('kit red-exception', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-red-exception-');
    vi.stubEnv('KIT_HOST', '');
    const file = featureRunPath(dir.path, 'FEATURE-001');
    const at = '2026-12-11T10:00:00.000Z';
    const tasks = { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } };
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 2, featureId: 'FEATURE-001', createdAt: at, updatedAt: at, tasks }));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await dir.cleanup();
  });

  async function kit(argv: string[]): Promise<{ exitCode: number; text: string }> {
    let text = '';
    const write = (s: string): void => void (text += s);
    const { exitCode } = await createDispatcher().dispatch({ argv, cwd: dir.path, stdout: write, stderr: write });
    return { exitCode, text };
  }

  async function exceptions() {
    const run = await loadFeatureRunState(dir.path, 'FEATURE-001');
    if (!run.ok) throw new Error(run.error.message);
    return run.value.tasks['TASK-001']!.redExceptions ?? [];
  }

  it('records the exception the user typed, with who approved it and why', async () => {
    const r = await kit(LINE);
    expect(r).toMatchObject({ exitCode: 0, text: expect.stringContaining('TASK-001') as string });
    expect(await exceptions()).toMatchObject([{ approvedBy: 'Asha', reason: 'legacy module has no tests' }]);
    const journal = await readJournal(dir.path, 'FEATURE-001');
    if (!journal.ok) throw new Error('no journal');
    expect(journal.value.find((e) => e.kind === 'red.exception')).toMatchObject({
      actor: { kind: 'human' },
      taskId: 'TASK-001',
      payload: { approvedBy: 'Asha' },
    });
  });

  it.each([
    ['KIT_HOST', 'opencode', LINE],
    ['--host', '', [...LINE, '--host', 'opencode']],
  ])('refuses an agent declared by %s, and names the form and the line', async (_how, host, argv) => {
    vi.stubEnv('KIT_HOST', host);
    const r = await kit(argv);
    expect(r.exitCode).toBe(3);
    expect(r.text).toContain('kit_approve_red_exception');
    expect(r.text).toContain('`!kit red-exception FEATURE-001 TASK-001 --by ');
    expect(await exceptions()).toEqual([]);
  });

  it('refuses an agent even when the host approved the call', async () => {
    vi.stubEnv('KIT_HOST', 'claude-code');
    await mintHookApprovalToken({ projectRoot: dir.path, argv: LINE, cwd: dir.path, host: 'claude-code' });
    expect((await kit(LINE)).exitCode).toBe(3);
    expect(await exceptions()).toEqual([]);
  });

  it('refuses an agent that calls the command past the dispatcher', async () => {
    vi.stubEnv('KIT_HOST', 'claude-code');
    const none = (): void => undefined;
    const ctx = { argv: LINE.slice(1), cwd: dir.path, stdout: none, stderr: none };
    expect((await redExceptionCommand.run(ctx)).exitCode).toBe(3);
    expect((await redExceptionCommand.run({ ...ctx, approvedInSession: { host: 'claude-code' } })).exitCode).toBe(3);
    expect(await exceptions()).toEqual([]);
  });

  it.each([
    ['no feature', ['red-exception']],
    ['no task', ['red-exception', 'FEATURE-001', '--by', 'Asha', '--reason', 'legacy']],
    ['no approver', ['red-exception', 'FEATURE-001', 'TASK-001', '--reason', 'legacy']],
    ['no reason', ['red-exception', 'FEATURE-001', 'TASK-001', '--by', 'Asha']],
    ['a flag in place of the approver', ['red-exception', 'FEATURE-001', 'TASK-001', '--by', '--reason', 'legacy']],
    ['a reason without quotes, which would be cut to its first word', [...LINE.slice(0, 6), 'legacy', 'module']],
    ['a blank reason', ['red-exception', 'FEATURE-001', 'TASK-001', '--by', 'Asha', '--reason', ' ']],
    ['the line with its blanks not filled in', ['red-exception', 'FEATURE-001', 'TASK-001', '--by', '<your name>', '--reason', '<your reason>']],
    ['a task the run does not have', ['red-exception', 'FEATURE-001', 'TASK-009', '--by', 'Asha', '--reason', 'legacy']],
    ['a feature id that is a path', ['red-exception', '../FEATURE-001', 'TASK-001', '--by', 'Asha', '--reason', 'legacy']],
  ])('records nothing for %s', async (_what, argv) => {
    expect((await kit(argv)).exitCode).toBe(1);
    expect(await exceptions()).toEqual([]);
  });

  it('shows its usage and records nothing for --help', async () => {
    const r = await kit([...LINE, '--help']);
    expect(r).toMatchObject({ exitCode: 0, text: expect.stringContaining('Usage: kit red-exception') as string });
    expect(await exceptions()).toEqual([]);
  });
});
