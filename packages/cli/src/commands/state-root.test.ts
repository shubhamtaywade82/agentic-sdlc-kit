// packages/cli/src/commands/state-root.test.ts
//
// AK-9: the root `kit state-root` reports is the root the snapshot store writes under, in every mode.
// The Mods pane locates snapshots through this command, so a mismatch would show it an empty pane.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectKey } from '@agentic-sdlc-kit/core';
import { writeCodeIntelligenceSnapshot } from '../application/code-intelligence/snapshot-store.js';
import { stateRootCommand, stateRootReport } from './state-root.js';
import type { CommandContext } from './types.js';

const KEYS = ['XDG_CONFIG_HOME', 'KIT_STATE_DIR'] as const;
let saved: Record<string, string | undefined>;
let repo: string;
let xdg: string;
let parent: string;

beforeEach(async () => {
  saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-state-cmd-repo-'));
  xdg = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-state-cmd-xdg-'));
  parent = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-state-cmd-parent-'));
  process.env.XDG_CONFIG_HOME = xdg;
  delete process.env.KIT_STATE_DIR;
});

afterEach(async () => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  for (const dir of [repo, xdg, parent]) await fs.rm(dir, { recursive: true, force: true });
});

function ctxFor(argv: string[] = []): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd: repo,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
}

async function writeGlobalConfig(text: string): Promise<void> {
  await fs.mkdir(path.join(xdg, 'agentic-sdlc-kit'), { recursive: true });
  await fs.writeFile(path.join(xdg, 'agentic-sdlc-kit', 'config.yml'), text, 'utf8');
}

/** Writes a snapshot through the real store and returns where it landed. */
async function snapshotFor(runId: string): Promise<string> {
  return writeCodeIntelligenceSnapshot({
    projectRoot: repo,
    runId,
    kind: 'impact-analysis',
    payload: { ok: true },
  });
}

function parseReport(ctx: { out: string[] }): Record<string, string> {
  return JSON.parse(ctx.out[0] ?? '{}') as Record<string, string>;
}

describe('kit state-root --json', () => {
  it('reports the default root, its source, and a projectId the core derives', async () => {
    const ctx = ctxFor(['--json']);
    expect((await stateRootCommand.run(ctx)).exitCode).toBe(0);
    const report = parseReport(ctx);
    expect(Object.keys(report)).toEqual(['projectRoot', 'stateRoot', 'projectId', 'source']);
    expect(report.stateRoot).toBe(path.join(repo, '.ai-kit'));
    expect(report.source).toBe('default');
    expect(report.projectId).toBe(projectKey(repo));
    expect(report.projectId).toMatch(/^[^/]+-[0-9a-f]{8}$/);
  });

  it('AK-9 (default): the reported root is where the snapshot store writes', async () => {
    const ctx = ctxFor(['--json']);
    await stateRootCommand.run(ctx);
    const written = await snapshotFor('run-default');
    expect(written.startsWith(path.join(parseReport(ctx).stateRoot, 'runs') + path.sep)).toBe(true);
    await expect(fs.stat(written)).resolves.toBeDefined();
  });

  it('AK-9 (KIT_STATE_DIR): the reported root is where the snapshot store writes', async () => {
    process.env.KIT_STATE_DIR = parent;
    const ctx = ctxFor(['--json']);
    await stateRootCommand.run(ctx);
    const report = parseReport(ctx);
    expect(report.source).toBe('env');
    expect(report.stateRoot.startsWith(parent + path.sep)).toBe(true);
    const written = await snapshotFor('run-env');
    expect(written.startsWith(path.join(report.stateRoot, 'runs') + path.sep)).toBe(true);
  });

  it('AK-9 (global config): the reported root is where the snapshot store writes', async () => {
    await writeGlobalConfig(`stateDir: ${parent}\n`);
    const ctx = ctxFor(['--json']);
    await stateRootCommand.run(ctx);
    const report = parseReport(ctx);
    expect(report.source).toBe('global-config');
    const written = await snapshotFor('run-global');
    expect(written.startsWith(path.join(report.stateRoot, 'runs') + path.sep)).toBe(true);
  });
});

describe('kit state-root (text)', () => {
  it('prints one labelled line per field when --json is not given', async () => {
    const ctx = ctxFor();
    expect((await stateRootCommand.run(ctx)).exitCode).toBe(0);
    const text = ctx.out[0] ?? '';
    expect(text).toMatch(/^projectRoot {2}\S/m);
    expect(text).toMatch(/^stateRoot {4}\S/m);
    expect(text).toMatch(/^source {7}default$/m);
  });
});

describe('kit state-root failures', () => {
  it('exits 1 with the reason on stderr when the global config is invalid, and reports nothing on stdout', async () => {
    await writeGlobalConfig('stateDir: relative/dir\n');
    const ctx = ctxFor(['--json']);
    const result = await stateRootCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    expect(ctx.err.join('')).toMatch(/is invalid.*must be an absolute path/);
    expect(ctx.out).toEqual([]);
  });

  it('an explicit environment that names no home reads no global config', () => {
    expect(stateRootReport(repo, {}).source).toBe('default');
  });
});
