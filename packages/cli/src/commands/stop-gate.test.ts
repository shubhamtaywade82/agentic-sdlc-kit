// packages/cli/src/commands/stop-gate.test.ts
//
// `kit stop-gate` — report mode, hook mode (the Claude Code Stop-hook
// JSON contract), and the fail-open rules that make the hook safe.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createStopGateCommand, stopGateCommand } from './stop-gate.js';
import type { CommandContext } from './types.js';

const execFileAsync = promisify(execFile);

interface Harness {
  readonly ctx: (argv: readonly string[]) => CommandContext;
  readonly out: string[];
  readonly err: string[];
  readonly root: string;
}

const PROFILE_YAML = [
  'schemaVersion: 1',
  "name: 'stop-gate-cli-test'",
  'stack:',
  '  - node',
  'commands:',
  '  test:',
  "    - ['node', 'check.js']",
  'stopGate:',
  '  build: false',
].join('\n');

async function setup(profileYaml = PROFILE_YAML): Promise<Harness> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-cli-'));
  await execFileAsync('git', ['init', '-q'], { cwd: root });
  await execFileAsync('git', ['config', 'user.email', 't@e.com'], { cwd: root });
  await execFileAsync('git', ['config', 'user.name', 'T'], { cwd: root });
  await fs.writeFile(path.join(root, 'a.txt'), 'seed\n');
  await execFileAsync('git', ['add', '.'], { cwd: root });
  await execFileAsync('git', ['commit', '-q', '-m', 'seed'], { cwd: root });
  // check.js fails until .done exists (same shape as the core fixtures).
  await fs.writeFile(
    path.join(root, 'check.js'),
    [
      'const fs = require("node:fs");',
      'if (!fs.existsSync(".done")) { console.error("not done"); process.exit(1); }',
      '',
    ].join('\n'),
  );
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), `${profileYaml}\n`);
  const out: string[] = [];
  const err: string[] = [];
  const ctx = (argv: readonly string[]): CommandContext =>
    ({
      argv,
      cwd: root,
      stdout: (t: string) => out.push(t),
      stderr: (t: string) => err.push(t),
    }) as unknown as CommandContext;
  return { ctx, out, err, root };
}

describe('kit stop-gate (report mode)', () => {
  it('fails with exit 1 and names the failing command and output', async () => {
    const h = await setup();
    try {
      const r = await stopGateCommand.run(h.ctx([]));
      expect(r.exitCode).toBe(1);
      expect(h.out.join('')).toContain('kit stop-gate:');
      expect(h.out.join('')).toContain('node check.js');
      expect(h.out.join('')).toContain('not done');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('passes with exit 0 once the work is done', async () => {
    const h = await setup();
    try {
      await fs.writeFile(path.join(h.root, '.done'), '');
      const r = await stopGateCommand.run(h.ctx([]));
      expect(r.exitCode).toBe(0);
      expect(h.out.join('')).toContain('PASSED');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('--json emits the structured outcome', async () => {
    const h = await setup();
    try {
      const r = await stopGateCommand.run(h.ctx(['--json']));
      expect(r.exitCode).toBe(1);
      const parsed = JSON.parse(h.out.join('')) as { verdict: string; progress: string };
      expect(parsed.verdict).toBe('failed');
      expect(parsed.progress).toBe('first');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('exit 1 (not a crash) when no profile exists', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-noprofile-'));
    try {
      const out: string[] = [];
      const err: string[] = [];
      const ctx = {
        argv: [],
        cwd: root,
        stdout: (t: string) => out.push(t),
        stderr: (t: string) => err.push(t),
      } as unknown as CommandContext;
      const r = await stopGateCommand.run(ctx);
      expect(r.exitCode).toBe(1);
      expect(err.join('')).toContain('Profile not found');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

/** Run one hook mode with the JSON the host would pass on stdin. */
async function hook(h: Harness, flag: string, payload: object): Promise<void> {
  const command = createStopGateCommand(async () => JSON.stringify(payload));
  const res = await command.run(h.ctx([flag]));
  expect(res.exitCode).toBe(0);
}

describe('kit stop-gate --stop-hook (Claude Code Stop contract)', () => {
  it('emits {"decision":"block","reason"} with exit 0 while checks fail', async () => {
    const h = await setup();
    try {
      const r = await stopGateCommand.run(h.ctx(['--stop-hook']));
      expect(r.exitCode).toBe(0);
      const parsed = JSON.parse(h.out.join('')) as { decision: string; reason: string };
      expect(parsed.decision).toBe('block');
      expect(parsed.reason).toContain('not done');
      expect(parsed.reason.length).toBeGreaterThan(0);
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('emits NOTHING and exit 0 when checks pass (let the stop stand)', async () => {
    const h = await setup();
    try {
      await fs.writeFile(path.join(h.root, '.done'), '');
      const r = await stopGateCommand.run(h.ctx(['--stop-hook']));
      expect(r.exitCode).toBe(0);
      expect(h.out.join('')).toBe('');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('emits nothing on the second identical pass (skip-if-unchanged)', async () => {
    const h = await setup();
    try {
      await fs.writeFile(path.join(h.root, '.done'), '');
      await stopGateCommand.run(h.ctx(['--stop-hook']));
      const second = await stopGateCommand.run(h.ctx(['--stop-hook']));
      expect(second.exitCode).toBe(0);
      expect(h.out.join('')).toBe(''); // both runs silent: passed, then skipped
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('ADR-0052: failures already present at session start never block the stop', async () => {
    const h = await setup();
    try {
      await hook(h, '--session-start', { session_id: 'a', source: 'startup' });
      expect(h.out.join('')).toBe('');
      await hook(h, '--stop-hook', { session_id: 'a' });
      expect(h.out.join('')).toBe('');
      // Report mode has no session, so it says plainly that the checks fail.
      const report = await stopGateCommand.run(h.ctx([]));
      expect(report.exitCode).toBe(1);
      expect(h.out.join('')).toContain('still failing');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it.each(['resume', 'clear', 'compact', 'fork', undefined])(
    'records no starting point for source %s',
    async (source) => {
      const h = await setup();
      try {
        await hook(h, '--session-start', { session_id: 'a', source });
        await hook(h, '--stop-hook', { session_id: 'a' });
        expect(h.out.join('')).toContain('"decision":"block"');
      } finally {
        await fs.rm(h.root, { recursive: true, force: true });
      }
    },
  );

  it.each(['', 'not json', '{"source":"startup"}', '{"session_id":"","source":"startup"}'])(
    'records no starting point for the payload %j',
    async (payload) => {
      const h = await setup();
      try {
        await createStopGateCommand(async () => payload).run(h.ctx(['--session-start']));
        await hook(h, '--stop-hook', { session_id: 'a' });
        expect(h.out.join('')).toContain('"decision":"block"');
      } finally {
        await fs.rm(h.root, { recursive: true, force: true });
      }
    },
  );

  it('--session-start FAILS OPEN without a profile', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-cli-noprof-'));
    try {
      const out: string[] = [];
      const ctx = {
        argv: ['--session-start'],
        cwd: root,
        stdout: (t: string) => out.push(t),
        stderr: (t: string) => out.push(t),
      } as unknown as CommandContext;
      const r = await stopGateCommand.run(ctx);
      expect(r.exitCode).toBe(0);
      expect(out.join('')).toBe('');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('FAILS OPEN: missing profile never blocks the stop', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-gate-open-'));
    try {
      const out: string[] = [];
      const ctx = {
        argv: ['--stop-hook'],
        cwd: root,
        stdout: (t: string) => out.push(t),
        stderr: () => undefined,
      } as unknown as CommandContext;
      const r = await stopGateCommand.run(ctx);
      expect(r.exitCode).toBe(0);
      expect(out.join('')).toBe('');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('FAILS OPEN: an unreadable profile never blocks the stop', async () => {
    const h = await setup('this: [is not: valid: yaml {{{');
    try {
      const r = await stopGateCommand.run(h.ctx(['--stop-hook']));
      expect(r.exitCode).toBe(0);
      expect(h.out.join('')).toBe('');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });
});

describe('kit stop-gate --help and registration', () => {
  it('prints usage', async () => {
    const h = await setup();
    try {
      const r = await stopGateCommand.run(h.ctx(['--help']));
      expect(r.exitCode).toBe(0);
      expect(h.out.join('')).toContain('USAGE');
      expect(h.out.join('')).toContain('--stop-hook');
    } finally {
      await fs.rm(h.root, { recursive: true, force: true });
    }
  });

  it('is registered in the dispatcher registry', async () => {
    const { createDispatcher } = await import('../application/dispatcher.js');
    const d = createDispatcher();
    expect(d.registry.get('stop-gate')).toBeDefined();
    expect(d.registry.list().length).toBeGreaterThanOrEqual(42);
  });
});
