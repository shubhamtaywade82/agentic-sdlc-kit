// packages/cli/src/commands/init.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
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

/** A project whose .ai-kit/project.yml is the canonical profile the command itself writes. */
async function projectWithCanonicalProfile(): Promise<string> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-order-'));
  await fs.writeFile(
    path.join(tmp, 'package.json'),
    JSON.stringify({ name: 'sdk-pkg', scripts: { test: 'node --test' } }),
  );
  expect((await initCommand.run(makeCtx([], tmp))).exitCode).toBe(0);
  return tmp;
}

const configPath = (tmp: string): string => path.join(tmp, '.ai-kit', 'project.yml');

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

  it('previews a reorder-only edit as a change, since the write decision treats it as one', async () => {
    const tmp = await projectWithCanonicalProfile();
    try {
      const lines = (await fs.readFile(configPath(tmp), 'utf8')).split('\n');
      [lines[0], lines[1]] = [lines[1]!, lines[0]!];
      await fs.writeFile(configPath(tmp), lines.join('\n'));

      const ctx = makeCtx([], tmp);
      expect((await initCommand.run(ctx)).exitCode).toBe(1);
      const err = ctx.err.join('');
      expect(err).toContain('Proposed diff:');
      expect(err).not.toContain('matches existing configuration');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('shows a removed duplicate list item as a removal, not as a match', async () => {
    const tmp = await projectWithCanonicalProfile();
    try {
      const lines = (await fs.readFile(configPath(tmp), 'utf8')).split('\n');
      const idx = lines.findIndex((line) => line.startsWith('  - '));
      expect(idx).toBeGreaterThanOrEqual(0);
      lines.splice(idx + 1, 0, lines[idx]!);
      await fs.writeFile(configPath(tmp), lines.join('\n'));

      const ctx = makeCtx([], tmp);
      expect((await initCommand.run(ctx)).exitCode).toBe(1);
      const err = ctx.err.join('');
      expect(err).toContain(`- ${lines[idx]}`);
      expect(err).not.toContain('matches existing configuration');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('reports a match only when the file is identical to the proposal', async () => {
    const tmp = await projectWithCanonicalProfile();
    try {
      const ctx = makeCtx([], tmp);
      expect((await initCommand.run(ctx)).exitCode).toBe(1);
      expect(ctx.err.join('')).toContain('Proposed profile matches existing configuration.');
    } finally {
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

  it('keeps a strictness the file declares on a bare --force re-run (ADR-0052)', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-strictness-'));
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
          'kind: library',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'strictness: lockdown',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      expect(updated).toContain('strictness: lockdown');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the stop-gate settings a file declares on a bare --force re-run (ADR-0034, ADR-0052)', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-stopgate-'));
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
          'kind: library',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'stopGate:',
          '  build: true',
          '  preexisting: block',
          '  baseline: checks',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      const parsed = parseProfileFromYaml(updated);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.value.stopGate).toEqual({
          build: true,
          preexisting: 'block',
          baseline: 'checks',
        });
      }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the approvals section and every other setting on a bare --force re-run (ADR-0060)', async () => {
    const tmp = await projectWithCanonicalProfile();
    try {
      const before = parseProfileFromYaml(await fs.readFile(configPath(tmp), 'utf8'));
      expect(before.ok).toBe(true);
      await fs.appendFile(
        configPath(tmp),
        [
          'strictness: enforced',
          'budgets:',
          '  runMinutes: 45',
          'approvals:',
          "  allowAlways: ['elicit']",
          '  allowAgentRelayed: []',
          '',
        ].join('\n'),
      );
      expect((await initCommand.run(makeCtx(['--force'], tmp))).exitCode).toBe(0);
      const after = parseProfileFromYaml(await fs.readFile(configPath(tmp), 'utf8'));
      expect(after.ok).toBe(true);
      if (!before.ok || !after.ok) return;
      expect(after.value).toEqual({
        ...before.value,
        strictness: 'enforced',
        budgets: { runMinutes: 45 },
        approvals: { allowAlways: ['elicit'], allowAgentRelayed: [] },
      });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the routing section and every other setting on a bare --force re-run (ADR-0054)', async () => {
    const tmp = await projectWithCanonicalProfile();
    try {
      const before = parseProfileFromYaml(await fs.readFile(configPath(tmp), 'utf8'));
      expect(before.ok).toBe(true);
      await fs.appendFile(
        configPath(tmp),
        ['strictness: enforced', 'routing:', '  mode: measured', '  defaultModel: default-model', '  minSamples: 30', ''].join('\n'),
      );
      expect((await initCommand.run(makeCtx(['--force'], tmp))).exitCode).toBe(0);
      const after = parseProfileFromYaml(await fs.readFile(configPath(tmp), 'utf8'));
      expect(after.ok).toBe(true);
      if (!before.ok || !after.ok) return;
      expect(after.value).toEqual({
        ...before.value,
        strictness: 'enforced',
        routing: { mode: 'measured', defaultModel: 'default-model', minSamples: 30 },
      });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the budgets a file declares on a bare --force re-run (ADR-0036)', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-budgets-'));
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
          'kind: library',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'budgets:',
          '  runMinutes: 240',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      const parsed = parseProfileFromYaml(updated);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.value.budgets).toEqual({ runMinutes: 240 });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the reuse and code-intelligence settings a Rails file declares on a --force re-run', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-rails-'));
    try {
      await fs.writeFile(
        path.join(tmp, 'Gemfile'),
        "source 'https://rubygems.org'\ngem 'rails', '~> 8.0'\n",
      );
      await fs.mkdir(path.join(tmp, '.ai-kit'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, '.ai-kit', 'project.yml'),
        [
          'schemaVersion: 1',
          'name: shop',
          'kind: application',
          'stack:',
          '  - ruby-rails',
          'commands: {}',
          'reuseDecisions:',
          '  required: false',
          'codeIntelligence:',
          '  provider: none',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      const parsed = parseProfileFromYaml(updated);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.value.reuseDecisions).toEqual({ required: false });
        expect(parsed.value.codeIntelligence?.provider).toBe('none');
      }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('keeps the review settings a file declares on a bare --force re-run', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-init-review-'));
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
          'kind: library',
          'stack:',
          '  - node-typescript',
          'commands: {}',
          'review:',
          '  required: true',
          '  blockOn: [P0, P1]',
          '  scanners: [rubocop, brakeman]',
          '',
        ].join('\n'),
      );

      const r = await initCommand.run(makeCtx(['--force'], tmp));
      expect(r.exitCode).toBe(0);
      const updated = await fs.readFile(path.join(tmp, '.ai-kit', 'project.yml'), 'utf8');
      const parsed = parseProfileFromYaml(updated);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.value.review).toEqual({
          required: true,
          blockOn: ['P0', 'P1'],
          scanners: ['rubocop', 'brakeman'],
        });
      }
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
