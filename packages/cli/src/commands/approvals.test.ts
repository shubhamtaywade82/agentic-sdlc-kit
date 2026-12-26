import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mintHookApprovalToken } from '@agentic-sdlc-kit/core';
import { createDispatcher } from '../application/dispatcher.js';
import { approvalsCommand } from './approvals.js';
import type { CommandContext } from './types.js';

const dirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

function ctxFor(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('kit approvals CLI (APPR-001 TASK-003)', () => {
  it('adds, lists, and revokes standing allow-always grants using XDG_CONFIG_HOME', async () => {
    const root = await tempDir('kit-approvals-cli-');
    const prevXdg = process.env['XDG_CONFIG_HOME'];
    const prevHost = process.env['KIT_HOST'];
    process.env['XDG_CONFIG_HOME'] = root;
    delete process.env['KIT_HOST'];
    try {
      const add = ctxFor(['add', 'lesson:*', '--repo', root], root);
      expect((await approvalsCommand.run(add)).exitCode).toBe(0);

      const list = ctxFor(['list', '--json'], root);
      expect((await approvalsCommand.run(list)).exitCode).toBe(0);
      const parsed = JSON.parse(list.out.join('')) as { grants: Array<{ id: string; pattern: string }> };
      expect(parsed.grants).toHaveLength(1);
      expect(parsed.grants[0]?.pattern).toBe('lesson:*');

      const revoke = ctxFor(['revoke', parsed.grants[0]!.id], root);
      expect((await approvalsCommand.run(revoke)).exitCode).toBe(0);

      const listAfter = ctxFor(['list', '--json'], root);
      expect((await approvalsCommand.run(listAfter)).exitCode).toBe(0);
      expect(JSON.parse(listAfter.out.join('')).grants).toEqual([]);
    } finally {
      if (prevXdg === undefined) delete process.env['XDG_CONFIG_HOME'];
      else process.env['XDG_CONFIG_HOME'] = prevXdg;
      if (prevHost === undefined) delete process.env['KIT_HOST'];
      else process.env['KIT_HOST'] = prevHost;
    }
  });

  it('refuses kit approvals add when declared as an agent host', async () => {
    const root = await tempDir('kit-approvals-agent-');
    const c = ctxFor(['add', 'lesson:*', '--host', 'gemini'], root);
    expect((await approvalsCommand.run(c)).exitCode).toBe(3);
  });

  it('dispatcher consumes a matching single-use hook token for human-only commands and rejects replay', async () => {
    const root = await tempDir('kit-dispatch-hook-');
    const prevHost = process.env['KIT_HOST'];
    process.env['KIT_HOST'] = 'claude-code';
    try {
      const { dispatch } = createDispatcher();
      const refused = await dispatch(ctxFor(['mod-profile', '--help'], root));
      expect(refused.exitCode).toBe(3);

      await mintHookApprovalToken({
        projectRoot: root,
        argv: ['mod-profile', '--help'],
        cwd: root,
        host: 'claude-code',
        scope: 'once',
        ttlMs: 60_000,
      });
      const allowed = await dispatch(ctxFor(['mod-profile', '--help'], root));
      expect(allowed.exitCode).toBe(0);

      const replayed = await dispatch(ctxFor(['mod-profile', '--help'], root));
      expect(replayed.exitCode).toBe(3);

      await mintHookApprovalToken({
        projectRoot: root,
        argv: ['mod-profile', '--help'],
        cwd: root,
        host: 'claude-code',
        scope: 'once',
        ttlMs: -1_000,
      });
      const expired = await dispatch(ctxFor(['mod-profile', '--help'], root));
      expect(expired.exitCode).toBe(3);

      await mintHookApprovalToken({
        projectRoot: root,
        argv: ['mod-profile', 'list'],
        cwd: root,
        host: 'claude-code',
        scope: 'once',
        ttlMs: 60_000,
      });
      const mismatched = await dispatch(ctxFor(['mod-profile', '--help'], root));
      expect(mismatched.exitCode).toBe(3);
    } finally {
      if (prevHost === undefined) delete process.env['KIT_HOST'];
      else process.env['KIT_HOST'] = prevHost;
    }
  });
});
