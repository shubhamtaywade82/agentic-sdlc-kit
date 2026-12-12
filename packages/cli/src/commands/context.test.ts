// packages/cli/src/commands/context.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
