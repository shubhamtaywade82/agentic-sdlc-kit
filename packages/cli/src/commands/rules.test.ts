// packages/cli/src/commands/rules.test.ts
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { rulesCommand } from './rules.js';
import type { CommandContext } from './types.js';

const run = promisify(execFile);

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

// A rule over a single file, and a source file that breaks it.
const RULE = `schemaVersion: 1
id: ARCH-CORE-001
title: t
statement: s
rationale: r
scope:
  paths:
    - "packages/core/src/**/*.ts"
status: active
mode: blocking
check:
  kind: import-boundary
  from: "@agentic-sdlc-kit/"
  allow:
    - "@agentic-sdlc-kit/contracts"
source: declared
confidence: 1
owner: architecture
`;
const BAD_SOURCE = await fs.readFile(
  new URL('../../../core/src/constitution/fixtures/core-imports-cli.txt', import.meta.url),
  'utf8',
);

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-rules-'));
  await fs.mkdir(path.join(root, '.ai-kit', 'constitution', 'rules'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'constitution', 'rules', 'ARCH-CORE-001.yml'), RULE);
  await fs.mkdir(path.join(root, 'packages', 'core', 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'packages', 'core', 'src', 'a.ts'), BAD_SOURCE);
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit rules', () => {
  it('prints help and exits 2 with no subcommand', async () => {
    const c = ctx([], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(2);
    expect(c.out.join('')).toContain('Usage: kit rules');
  });

  it('list shows loaded rules', async () => {
    const c = ctx(['list'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('ARCH-CORE-001');
  });

  it('evaluate exits 1 and names the file and line when the gate fails', async () => {
    const c = ctx(['evaluate'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(1);
    const text = c.out.join('');
    expect(text).toContain('Gate: FAILED');
    expect(text).toContain('packages/core/src/a.ts:1');
  });

  it('evaluate --json emits the evaluation', async () => {
    const c = ctx(['evaluate', '--json'], root);
    await rulesCommand.run(c);
    expect(JSON.parse(c.out.join('')).gate).toBe('failed');
  });

  it('resolve lists rules applying to the given files', async () => {
    const c = ctx(['resolve', '--files', 'packages/core/src/a.ts'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('ARCH-CORE-001: 1 file(s)');
  });

  it('baseline without --accept previews and writes nothing', async () => {
    const c = ctx(['baseline'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Baseline diff: 1 added, 0 removed, 0 changed');
    await expect(fs.access(path.join(root, '.ai-kit', 'constitution', 'baseline.json'))).rejects.toThrow();
  });

  it('baseline --accept refuses without a git revision', async () => {
    const c = ctx(['baseline', '--accept'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('git revision is required');
  });

  it('baseline --accept writes the baseline at the current git revision, and evaluate then passes', async () => {
    const git = (args: string[]) => run('git', args, { cwd: root });
    await git(['init', '-q']);
    await git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init']);

    const accept = ctx(['baseline', '--accept'], root);
    expect((await rulesCommand.run(accept)).exitCode).toBe(0);
    const written = JSON.parse(
      await fs.readFile(path.join(root, '.ai-kit', 'constitution', 'baseline.json'), 'utf8'),
    );
    expect(written.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(written.entries).toHaveLength(1);

    const evaluate = ctx(['evaluate'], root);
    expect((await rulesCommand.run(evaluate)).exitCode).toBe(0);
    expect(evaluate.out.join('')).toContain('1 baselined');
  });

  it('rejects an unknown subcommand with exit 2', async () => {
    expect((await rulesCommand.run(ctx(['frobnicate'], root))).exitCode).toBe(2);
  });

  it('explain prints the rule and its applicability', async () => {
    const c = ctx(['explain', 'ARCH-CORE-001'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('ARCH-CORE-001  active  blocking  import-boundary');
    expect(text).toContain('applies to:  1 file(s)');
    expect(text).toContain('introduced:  none (no committed history)');
  });

  it('explain --json emits a contract-valid explanation', async () => {
    const c = ctx(['explain', 'ARCH-CORE-001', '--json'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.ruleId).toBe('ARCH-CORE-001');
    expect(parsed.matchedFiles).toBe(1);
  });

  it('explain without an id is a usage error (exit 2)', async () => {
    expect((await rulesCommand.run(ctx(['explain'], root))).exitCode).toBe(2);
  });

  it('baseline --json emits a contract-valid diff and writes nothing without --accept', async () => {
    const c = ctx(['baseline', '--json'], root);
    expect((await rulesCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.added).toHaveLength(1);
    expect(parsed.accepted).toBe(false);
    await expect(fs.access(path.join(root, '.ai-kit', 'constitution', 'baseline.json'))).rejects.toThrow();
  });
});
