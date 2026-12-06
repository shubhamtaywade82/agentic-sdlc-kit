// packages/cli/src/commands/init.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { initCommand } from './init.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

describe('initCommand', () => {
  it('shows help when --help is passed', async () => {
    const ctx = makeCtx(['--help'], '/');
    const r = await initCommand.run(ctx);
    expect(r.exitCode).toBe(0);
    expect(ctx.out[0]).toContain('Usage: kit init');
  });

  it('initializes project in a temp directory', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-test-'));
    try {
      await fs.writeFile(
        path.join(tmp, 'package.json'),
        JSON.stringify({ name: 'my-test-app', scripts: { test: 'node --test' } }),
      );

      const ctx = makeCtx([], tmp);
      const r = await initCommand.run(ctx);
      expect(r.exitCode).toBe(0);

      const configPath = path.join(tmp, '.ai-kit', 'project.yml');
      const stat = await fs.stat(configPath);
      expect(stat.isFile()).toBe(true);

      const content = await fs.readFile(configPath, 'utf8');
      expect(content).toContain('schemaVersion: 1');
      expect(content).toContain(`name: ${path.basename(tmp).toLowerCase()}`);

      // Running again without --force must fail
      const r2 = await initCommand.run(ctx);
      expect(r2.exitCode).toBe(1);

      // Running with --force must succeed
      const ctxForce = makeCtx(['--force'], tmp);
      const r3 = await initCommand.run(ctxForce);
      expect(r3.exitCode).toBe(0);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('creates state/reports under KIT_STATE_DIR, not in the project', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-state-'));
    const proj = path.join(tmp, 'proj');
    const stateDir = path.join(tmp, 'state');
    await fs.mkdir(proj);
    await fs.writeFile(
      path.join(proj, 'package.json'),
      JSON.stringify({ name: 'p', scripts: { test: 'node --test' } }),
    );
    process.env['KIT_STATE_DIR'] = stateDir;
    try {
      const r = await initCommand.run(makeCtx([], proj));
      expect(r.exitCode).toBe(0);
      expect(await fs.readdir(path.join(proj, '.ai-kit'))).toEqual(['project.yml']);
      const [sub] = await fs.readdir(stateDir);
      expect((await fs.readdir(path.join(stateDir, sub!))).sort()).toEqual(['reports', 'state']);
    } finally {
      delete process.env['KIT_STATE_DIR'];
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the release channel and kind the file declares on a bare --force re-run', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-keep-'));
    try {
      await fs.writeFile(
        path.join(tmp, 'package.json'),
        JSON.stringify({ name: 'sdk-pkg', scripts: { test: 'node --test' } }),
      );
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, '.ai-kit', 'project.yml'),
        [
          'schemaVersion: 1',
          'name: sdk-pkg',
          'kind: workbench',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'release:',
          '  channel: rubygems',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      expect(updated).toContain('kind: workbench');
      expect(updated).toContain('channel: rubygems');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps an explicit release opt-out (channel none) rather than re-suggesting a channel', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-none-'));
    try {
      await fs.writeFile(
        path.join(tmp, 'package.json'),
        JSON.stringify({ name: 'sdk-pkg', scripts: { test: 'node --test' } }),
      );
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, '.ai-kit', 'project.yml'),
        [
          'schemaVersion: 1',
          'name: sdk-pkg',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'release:',
          '  channel: none',
          '',
        ].join('\n'),
      );

      expect((await initCommand.run(makeCtx(['--force'], tmp))).exitCode).toBe(0);
      const once = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      expect(once).toContain('channel: none');
      expect(once).not.toContain('channel: npm');
      // A second bare run must reach the same file: the opt-out is stable, not a flip-flop.
      expect((await initCommand.run(makeCtx(['--force'], tmp))).exitCode).toBe(0);
      expect(await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8')).toBe(once);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('shows diff without overwriting, and preserves custom sections on --force with --profile', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-diff-'));
    try {
      await fs.writeFile(
        path.join(tmp, 'package.json'),
        JSON.stringify({ name: 'sdk-pkg', scripts: { test: 'node --test' } }),
      );
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, '.ai-kit', 'project.yml'),
        [
          'schemaVersion: 1',
          'name: sdk-pkg',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'constitution:',
          '  required: true',
          '',
        ].join('\n'),
      );

      const preview = makeCtx([tmp, '--profile', 'node-typescript-sdk'], tmp);
      const rPreview = await initCommand.run(preview);
      expect(rPreview.exitCode).toBe(1);
      expect(preview.err.join('')).toContain('Proposed diff:');
      expect(preview.err.join('')).toContain('+ kind: library');

      const apply = makeCtx([tmp, '--profile', 'node-typescript-sdk', '--force'], tmp);
      const rApply = await initCommand.run(apply);
      expect(rApply.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      expect(updated).toContain('kind: library');
      expect(updated).toContain('channel: npm');
      expect(updated).toContain('required: true');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
