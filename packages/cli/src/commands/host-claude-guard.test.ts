// packages/cli/src/commands/host-claude-guard.test.ts
import { describe, expect, it } from 'vitest';
import { activateClaudeGuard, type GuardRunResult } from './host-claude-guard.js';

const ok = (message = 'installed'): GuardRunResult => ({
  code: 0,
  stdout: `${JSON.stringify({ command: 'install', outcome: 'ok', message })}\n`,
  stderr: '',
});

describe('activateClaudeGuard', () => {
  it('should report active when both plugin commands exit 0 with outcome ok', () => {
    const calls: Array<{ argv: string[]; cwd: string }> = [];
    const result = activateClaudeGuard({
      scope: 'project',
      cwd: '/project',
      marketplaceDir: '/kit',
      run: (argv, cwd) => {
        calls.push({ argv, cwd });
        return ok();
      },
    });
    expect(result.active).toBe(true);
    if (result.active) expect(result.detail).toBeTruthy();
    expect(calls).toEqual([
      {
        argv: ['plugin', 'marketplace', 'add', '/kit', '--scope', 'project', '--json'],
        cwd: '/project',
      },
      {
        argv: ['plugin', 'install', 'sdlc-guard@agentic-sdlc-kit', '--scope', 'project', '--json'],
        cwd: '/project',
      },
    ]);
  });

  it('should report inactive with "claude CLI not found on PATH" when run reports ENOENT', () => {
    let calls = 0;
    const result = activateClaudeGuard({
      scope: 'user',
      cwd: '/project',
      marketplaceDir: '/kit',
      run: () => {
        calls += 1;
        return { code: 'ENOENT', stdout: '', stderr: 'spawnSync claude ENOENT' };
      },
    });
    expect(result).toEqual({ active: false, reason: 'claude CLI not found on PATH' });
    expect(calls).toBe(1);
  });

  it('should report inactive when install exits non-zero and carry the CLI message', () => {
    let calls = 0;
    const result = activateClaudeGuard({
      scope: 'project',
      cwd: '/project',
      marketplaceDir: '/kit',
      run: () => {
        calls += 1;
        return calls === 1
          ? { code: 0, stdout: '{"outcome":"ok","message":"added"}\n', stderr: '' }
          : {
              code: 1,
              stdout: '{"outcome":"error","message":"plugin not found"}\n',
              stderr: '',
            };
      },
    });
    expect(result.active).toBe(false);
    if (!result.active) expect(result.reason).toContain('plugin not found');
  });

  it('should report inactive when a command prints an outcome other than ok', () => {
    const result = activateClaudeGuard({
      scope: 'user',
      cwd: '/project',
      marketplaceDir: '/kit',
      run: () => ({
        code: 0,
        stdout: 'warning line\n{"outcome":"refused","message":"marketplace rejected"}\n',
        stderr: '',
      }),
    });
    expect(result).toEqual({ active: false, reason: 'marketplace rejected' });
  });

  it('should report inactive with the no-marketplace reason when marketplaceDir is null, and run nothing', () => {
    let calls = 0;
    const result = activateClaudeGuard({
      scope: 'project',
      cwd: '/project',
      marketplaceDir: null,
      run: () => {
        calls += 1;
        return ok();
      },
    });
    expect(result).toEqual({
      active: false,
      reason: 'this kit install carries no Claude Code marketplace',
    });
    expect(calls).toBe(0);
  });
});
