// packages/core/src/onboard/conflicts.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runOnboardDryRun } from './dry-run.js';
import { findConflicts, toolsMissing } from './conflicts.js';

let root: string;
let savedPath: string | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-onboard-conflicts-'));
  savedPath = process.env['PATH'];
});
afterEach(async () => {
  process.env['PATH'] = savedPath;
  await fs.rm(root, { recursive: true, force: true });
});

const write = async (rel: string, text: string): Promise<void> => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), text);
};

describe('declaration conflicts', () => {
  it('reports two ESLint configs as a conflict', async () => {
    await write('.eslintrc.json', JSON.stringify({ rules: { 'no-eval': 'error' } }));
    await write('eslint.config.js', 'export default [];\n');
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.conflicts).toEqual([
      expect.objectContaining({
        kind: 'multiple-config-files',
        subject: 'eslint',
        paths: ['.eslintrc.json', 'eslint.config.js'],
      }),
    ]);
  });

  it('does not report tsconfig.json with tsconfig.base.json (extends is the normal layout)', async () => {
    await write('tsconfig.base.json', JSON.stringify({ compilerOptions: { strict: true } }));
    await write('tsconfig.json', JSON.stringify({ extends: './tsconfig.base.json' }));
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.conflicts).toEqual([]);
  });

  it('reports the same instruction in two sources as a duplicate', async () => {
    await write('AGENTS.md', '- You must keep tests green.\n');
    await write('CLAUDE.md', '- You must keep tests green.\n');
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.conflicts).toEqual([
      expect.objectContaining({ kind: 'duplicate-statement', paths: ['AGENTS.md', 'CLAUDE.md'] }),
    ]);
  });

  it('matches duplicates regardless of case and emphasis', () => {
    const conflicts = findConflicts([], [
      { id: 'a', kind: 'agent-instruction', statement: 'You MUST keep tests green.', source: { path: 'AGENTS.md', line: 1 }, status: 'proposed' },
      { id: 'b', kind: 'agent-instruction', statement: '**You must keep tests green.**', source: { path: 'CLAUDE.md', line: 2 }, status: 'proposed' },
    ]);
    expect(conflicts).toHaveLength(1);
  });
});

describe('missing tools', () => {
  const harvested = [
    { spec: { rel: '.eslintrc.json', tool: 'eslint', multipleIsConflict: true }, present: true },
  ];

  it('reports a configured tool that is not installed', async () => {
    const missing = await toolsMissing(root, harvested, { PATH: '' });
    expect(missing).toEqual([{ tool: 'eslint', declaredIn: '.eslintrc.json' }]);
  });

  it('does not report a tool found on PATH', async () => {
    const bin = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-bin-'));
    try {
      const exe = path.join(bin, 'eslint');
      await fs.writeFile(exe, '#!/bin/sh\n');
      await fs.chmod(exe, 0o755);
      expect(await toolsMissing(root, harvested, { PATH: bin })).toEqual([]);
    } finally {
      await fs.rm(bin, { recursive: true, force: true });
    }
  });

  it('does not report a tool installed in node_modules/.bin', async () => {
    await write('node_modules/.bin/eslint', '#!/bin/sh\n');
    await fs.chmod(path.join(root, 'node_modules', '.bin', 'eslint'), 0o755);
    expect(await toolsMissing(root, harvested, { PATH: '' })).toEqual([]);
  });

  it('end to end: the dry run names the missing tool', async () => {
    await write('.eslintrc.json', JSON.stringify({ rules: {} }));
    process.env['PATH'] = '';
    const res = await runOnboardDryRun(root);
    expect(res.ok && res.value.missingTools).toEqual([{ tool: 'eslint', declaredIn: '.eslintrc.json' }]);
  });
});
