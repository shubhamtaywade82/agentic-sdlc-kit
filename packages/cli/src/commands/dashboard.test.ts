// packages/cli/src/commands/dashboard.test.ts
//
// `kit dashboard snapshot --json` must print a document the plugin's
// contract accepts, and must state git facts only when git reports them.
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DashboardSnapshotSchema } from '@agentic-sdlc-kit/contracts';
import { buildDashboardSnapshot, dashboardCommand, formatHuman } from './dashboard.js';
import type { CommandContext } from './types.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dashboard-cmd-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

describe('kit dashboard snapshot', () => {
  it('outside a git repository: repository unavailable, no runs, document still valid', async () => {
    const c = ctx(['snapshot', '--json'], dir);
    const result = await dashboardCommand.run(c);
    expect(result.exitCode).toBe(0);
    const parsed = DashboardSnapshotSchema.parse(JSON.parse(c.out.join('')));
    expect(parsed.repository.status).toBe('unavailable');
    expect(parsed.repository.branch).toBeNull();
    expect(parsed.runs).toEqual({ status: 'ok', items: [] });
  });

  it('inside a repository with a commit: branch and full HEAD sha come from git', async () => {
    const git = (args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, stdio: 'pipe' });
    git(['init', '-q', '-b', 'feature/x']);
    await fs.writeFile(path.join(dir, 'a.txt'), 'a\n');
    git(['add', 'a.txt']);
    git(['commit', '-q', '-m', 'init']);
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();

    const c = ctx(['snapshot', '--json'], dir);
    await dashboardCommand.run(c);
    const parsed = DashboardSnapshotSchema.parse(JSON.parse(c.out.join('')));
    expect(parsed.repository.status).toBe('ok');
    expect(parsed.repository.branch).toBe('feature/x');
    expect(parsed.repository.headSha).toBe(head);
  });

  it('an unknown subcommand fails with exit 1 and prints nothing to stdout', async () => {
    const c = ctx(['events'], dir);
    const result = await dashboardCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.out).toEqual([]);
    expect(c.err.join('')).toContain("unknown subcommand 'events'");
  });

  it('without --json prints a human summary, not JSON', async () => {
    const c = ctx(['snapshot'], dir);
    await dashboardCommand.run(c);
    expect(c.out.join('')).toMatch(/^repository: /);
    expect(c.out.join('')).toContain('runs: none');
  });

  it('escapes control characters in a runs reason before printing it', async () => {
    const snapshot = await buildDashboardSnapshot(dir, new Date());
    const text = formatHuman({
      ...snapshot,
      runs: { status: 'unavailable', reason: 'bad\u202e\nNext: forged', items: [] },
    });
    expect(text).not.toContain('\u202e');
    expect(text).not.toMatch(/^Next: forged$/m);
    expect(text.split('\n')).toContain('runs: unavailable — bad\\u202e\\u000aNext: forged');
  });
});
