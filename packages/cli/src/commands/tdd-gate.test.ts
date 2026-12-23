// packages/cli/src/commands/tdd-gate.test.ts
//
// `kit tdd-gate status` (KIT-E1): the read-only, frozen schemaVersion 1 host
// contract for strictness and the fail-closed governed-run predicate.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureRunsDir, projectKey, saveFeatureRunState } from '@agentic-sdlc-kit/core';
import { tddGateCommand } from './tdd-gate.js';
import type { CommandContext, CommandResult } from './types.js';

let project = '';
let configHome = '';
let stateParent = '';

function ctx(argv: readonly string[]): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd: project, stdout: (s) => out.push(s), stderr: (s) => err.push(s), out, err };
}

function profileYaml(strictness?: string): string {
  return [
    'schemaVersion: 1',
    'name: demo-library',
    'kind: library',
    'stack:',
    '  - node-typescript',
    'commands: {}',
    ...(strictness === undefined ? [] : [`strictness: ${strictness}`]),
    '',
  ].join('\n');
}

async function writeKitConfig(text: string): Promise<void> {
  const dir = path.join(configHome, 'agentic-sdlc-kit');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'config.yml'), text);
}

async function writeProfile(text: string): Promise<void> {
  await fs.mkdir(path.join(project, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(project, '.ai-kit', 'project.yml'), text);
}

async function snapshotTree(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const rel of (await fs.readdir(root, { recursive: true })).sort()) {
    const full = path.join(root, rel);
    const stat = await fs.stat(full);
    out[rel] = stat.isDirectory() ? 'dir' : (await fs.readFile(full)).toString('base64');
  }
  return out;
}

async function runStatus(argv: string[]): Promise<{
  result: CommandResult;
  ctx: CommandContext & { out: string[]; err: string[] };
  report: Record<string, unknown>;
}> {
  const c = ctx(argv);
  const result = await tddGateCommand.run(c);
  return { result, ctx: c, report: JSON.parse(c.out.join('')) as Record<string, unknown> };
}

beforeEach(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tdd-gate-project-'));
  configHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tdd-gate-config-'));
  stateParent = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tdd-gate-state-'));
  vi.stubEnv('XDG_CONFIG_HOME', configHome);
  vi.stubEnv('KIT_STATE_DIR', stateParent);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const dir of [project, configHome, stateParent]) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('kit tdd-gate status', () => {
  it('should print enforced from default with governedRunActive false when no config or profile', async () => {
    for (const argv of [['status'], ['status', '--json']]) {
      const { result, ctx: c, report } = await runStatus(argv);
      expect(result.exitCode).toBe(0);
      expect(c.out.length).toBe(1);
      expect(report).toEqual({
        schemaVersion: 1,
        projectRoot: project,
        strictness: { mode: 'enforced', source: 'default', ignored: [] },
        governedRunActive: false,
        activeRuns: [],
        unreadableRuns: [],
      });
    }
  });

  it('should take trusted Kit strictness and report a loosening profile in ignored', async () => {
    await writeKitConfig('strictness: lockdown\n');
    await writeProfile(profileYaml('advisory'));
    const { result, report } = await runStatus(['status']);
    expect(result.exitCode).toBe(0);
    expect(report.strictness).toEqual({
      mode: 'lockdown',
      source: 'kit',
      ignored: [{ source: 'repo', requested: 'advisory', why: 'cannot_loosen' }],
    });
  });

  it('should tighten strictness when --host-strictness is lockdown', async () => {
    const { result, report } = await runStatus(['status', '--host-strictness', 'lockdown']);
    expect(result.exitCode).toBe(0);
    expect(report.strictness).toEqual({ mode: 'lockdown', source: 'task', ignored: [] });
  });

  it('should report --host-strictness advisory in ignored under Kit enforced', async () => {
    await writeKitConfig('strictness: enforced\n');
    const { result, report } = await runStatus(['status', '--host-strictness', 'advisory']);
    expect(result.exitCode).toBe(0);
    expect(report.strictness).toEqual({
      mode: 'enforced',
      source: 'kit',
      ignored: [{ source: 'task', requested: 'advisory', why: 'cannot_loosen' }],
    });
  });

  it('should exit 1 with a JSON error object when trusted Kit config is invalid', async () => {
    await writeKitConfig('strictness: relaxed\n');
    const { result, ctx: c, report } = await runStatus(['status']);
    expect(result.exitCode).toBe(1);
    expect(c.err).toEqual([]);
    expect(c.out.length).toBe(1);
    expect(report.schemaVersion).toBe(1);
    expect(report.error).toEqual({
      message: expect.stringMatching(/config\.yml is invalid.*strictness/),
    });
  });

  it('should exit 1 with a JSON error object when the project profile is invalid', async () => {
    await writeProfile(profileYaml('relaxed'));
    const { result, ctx: c, report } = await runStatus(['status']);
    expect(result.exitCode).toBe(1);
    expect(c.err).toEqual([]);
    expect(report.schemaVersion).toBe(1);
    expect(report.error).toEqual({
      message: expect.stringMatching(/project\.yml is invalid.*strictness/),
    });
  });

  it('should exit 1 with a JSON error object for a bad --host-strictness value', async () => {
    const { result, ctx: c, report } = await runStatus(['status', '--host-strictness', 'relaxed']);
    expect(result.exitCode).toBe(1);
    expect(c.err).toEqual([]);
    expect(c.out.length).toBe(1);
    expect(report).toEqual({
      schemaVersion: 1,
      error: { message: expect.stringMatching(/host-strictness.*relaxed/) },
    });
  });

  it('should exit 1 with a JSON error object for an unknown subcommand', async () => {
    const { result, ctx: c, report } = await runStatus(['bogus']);
    expect(result.exitCode).toBe(1);
    expect(c.err).toEqual([]);
    expect(report).toEqual({
      schemaVersion: 1,
      error: { message: expect.stringContaining("unknown subcommand 'bogus'") },
    });
  });

  it('should report governedRunActive true when a feature-run file is unreadable', async () => {
    const runsDir = featureRunsDir(project);
    await fs.mkdir(runsDir, { recursive: true });
    await fs.writeFile(path.join(runsDir, 'BUG-9.json'), '{not json', 'utf8');
    const { result, report } = await runStatus(['status']);
    expect(result.exitCode).toBe(0);
    expect(report.governedRunActive).toBe(true);
    expect(report.activeRuns).toEqual([]);
    expect(report.unreadableRuns).toEqual(['BUG-9']);
  });

  it('should write nothing when reporting status', async () => {
    await writeProfile(profileYaml('enforced'));
    await saveFeatureRunState(project, {
      schemaVersion: 2,
      featureId: 'FEATURE-001',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'red', records: [] } },
    });
    const stateRoot = path.join(stateParent, projectKey(project));
    const projectBefore = await snapshotTree(project);
    const stateBefore = await snapshotTree(stateRoot);
    const { result, report } = await runStatus(['status', '--host-strictness', 'lockdown']);
    expect(result.exitCode).toBe(0);
    expect(report.governedRunActive).toBe(true);
    expect(await snapshotTree(project)).toEqual(projectBefore);
    expect(await snapshotTree(stateRoot)).toEqual(stateBefore);
  });
});
