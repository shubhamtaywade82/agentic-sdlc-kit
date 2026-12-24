// packages/cli/src/commands/context.test.ts
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { moduleCardsDir } from '@agentic-sdlc-kit/core';
import { exemptFeatureFromClarification } from '@agentic-sdlc-kit/testing';
import { contextCommand } from './context.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-context-'));
  await exemptFeatureFromClarification(root, 'FEATURE-001');
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit context', () => {
  it('prints the human summary and says when no files were given', async () => {
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('Constitution:  absent');
    expect(text).toContain('Files:         none given');
    expect(text).toContain('not evaluated');
  });

  it('--json emits a contract-valid context for the given files', async () => {
    const c = ctx(['--json', '--files', 'packages/core/src/a.ts'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.files).toEqual(['packages/core/src/a.ts']);
  });

  it('reports an invalid profile as an error, not an empty context', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), 'schemaVersion: 1\nbogus: true\n');
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(1);
  });
});

describe('kit context --session (PORT-12)', () => {
  it('prints the honest brief when nothing exists (hook-safe: exit 0)', async () => {
    const c = ctx(['--session'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('kit session brief');
    expect(text).toContain('No active feature runs');
  });

  it('lists an active run with its next invocation', async () => {
    await fs.mkdir(path.join(root, '.ai-kit', 'state', 'feature-runs'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'project.yml'),
      ['schemaVersion: 1', "name: 'ctx-session'", 'stack:', '  - node', 'commands:', '  test:', "    - ['node', '--test']"].join('\n') + '\n',
    );
    const updatedAt = '2026-12-11T10:00:00.000Z';
    const state = {
      schemaVersion: 2, featureId: 'FEATURE-001', createdAt: updatedAt, updatedAt,
      tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } },
    };
    await fs.writeFile(
      path.join(root, '.ai-kit', 'state', 'feature-runs', 'FEATURE-001.json'),
      JSON.stringify(state, null, 2) + '\n',
    );
    await fs.mkdir(path.join(root, 'docs', 'plans', 'FEATURE-001'), { recursive: true });
    await fs.writeFile(
      path.join(root, 'docs', 'plans', 'FEATURE-001', 'plan.json'),
      JSON.stringify({
        featureId: 'FEATURE-001',
        tasks: [{
          id: 'TASK-001', description: 'fixture task',
          acceptanceCriteria: ['ACC-001: fixture criterion'],
          verification: { command: ['node', '--test'], expectedStatus: 'passed' },
          dependencies: [], likelyFiles: [], estimatedScope: 's', risk: 'low',
        }],
        edges: [], verticalSlices: [],
      }, null, 2) + '\n',
    );
    const c = ctx(['--session'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('FEATURE-001');
    expect(text).toContain('task.red');
    expect(text).toContain('kit feature');
  });

  it('--session --json emits the contract-valid brief', async () => {
    const c = ctx(['--session', '--json'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.runs).toEqual([]);
    expect(parsed.project.name).toBe(path.basename(root));
  });

  it('the default (no --session) mode is unchanged: file-scoped context', async () => {
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Project:');
    expect(c.out.join('')).not.toContain('kit session brief');
  });

  it('--help documents --session', async () => {
    const c = ctx(['--help'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('--session');
  });
});

function moduleCard(module: string): Record<string, unknown> {
  const hash = createHash('sha256').update('original content\n').digest('hex');
  return {
    schemaVersion: 1,
    module,
    purpose: 'the auth module',
    publicApi: [{ symbol: 'login', why: 'the one entry point' }],
    gotchas: ['sessions expire after a day'],
    tests: ['src/auth.test.ts'],
    files: ['src/auth.ts'],
    contentHash: hash,
    fileHashes: { 'src/auth.ts': hash },
    writtenAt: '2026-12-12T10:00:00Z',
  };
}

describe('kit context success output', () => {
  it('spells out control characters in a project name on its own field line', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: demo\u001b[2J\nstack:\n  - node-typescript\ncommands: {}\n',
    );
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).not.toContain('\u001b');
    expect(text.split('\n')).toContain('Project:       demo\\u001b[2J');
  });

  it('spells out control characters in a module card name in --cards', async () => {
    const cards = moduleCardsDir(root);
    await fs.mkdir(cards, { recursive: true });
    await fs.writeFile(
      path.join(cards, 'auth.json'),
      JSON.stringify(moduleCard('auth\u001b[2J')),
      'utf8',
    );
    const c = ctx(['--cards'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).not.toContain('\u001b');
    expect(
      text
        .split('\n')
        .some((line) => line.endsWith('auth\\u001b[2J  (1 files, written 2026-12-12T10:00:00Z)')),
    ).toBe(true);
  });

  it('spells out control characters in a changed file of a module card in --cards', async () => {
    const cards = moduleCardsDir(root);
    await fs.mkdir(cards, { recursive: true });
    const card = { ...moduleCard('auth'), files: ['src/auth\u001b[2J.ts'] };
    await fs.writeFile(path.join(cards, 'auth.json'), JSON.stringify(card), 'utf8');
    const c = ctx(['--cards'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).not.toContain('\u001b');
    expect(text).toContain('changed: src/auth\\u001b[2J.ts (gone)');
  });
});

describe('kit context error output', () => {
  const ESC = '\u001b';

  async function writeBrokenProfile(): Promise<void> {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'project.yml'),
      'name: demo\n\u001b[2Jbroken line without colon [\n',
    );
  }

  it('spells out control characters in a profile error from the default mode', async () => {
    await writeBrokenProfile();
    const c = ctx([], root);
    const result = await contextCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.err.join('')).toContain('\\u001b[2J');
    expect(c.err.join('')).not.toContain(ESC);
    expect(result.message).not.toContain(ESC);
  });

  it('spells out control characters in a profile error from --session', async () => {
    await writeBrokenProfile();
    const c = ctx(['--session'], root);
    const result = await contextCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.err.join('')).toContain('\\u001b[2J');
    expect(c.err.join('')).not.toContain(ESC);
    expect(result.message).not.toContain(ESC);
  });

  it('spells out control characters in a plan parse error quoted by --pack', async () => {
    await fs.mkdir(path.join(root, 'docs', 'plans', 'FEATURE-001'), { recursive: true });
    await fs.writeFile(
      path.join(root, 'docs', 'plans', 'FEATURE-001', 'plan.json'),
      '{"tasks": \u001b}\n',
    );
    const c = ctx(['--pack', 'TASK-001', '--feature', 'FEATURE-001'], root);
    const result = await contextCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.err.join('')).toContain('\\u001b');
    expect(c.err.join('')).not.toContain(ESC);
    expect(result.message).not.toContain(ESC);
  });
});
