// packages/core/src/verification/stop-gate-baseline.test.ts
//
// ADR-0052: failures already present on the tree a session started from are
// the developer's starting point, not the agent's unfinished work. The Stop
// hook reports them without blocking (stopGate.preexisting: advise, the
// default); a failing category the session added still blocks; with no
// baseline, or with preexisting: block, the gate behaves as before.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProjectProfile } from '@agentic-sdlc-kit/contracts';
import {
  readStopGateBaseline,
  recordStopGateSessionStart,
  runStopGate,
  stopGateBaselinePath,
} from './stop-gate.js';

const run = promisify(execFile);
let root = '';
let env: NodeJS.ProcessEnv = {};

/** test fails until .test-ok exists; lint fails until .lint-ok exists. */
function profile(stopGate: Record<string, unknown> = {}): ProjectProfile {
  const gate = (marker: string) => [
    'node',
    '-e',
    `process.exit(require("fs").existsSync("${marker}")?0:1)`,
  ];
  return {
    schemaVersion: 1,
    name: 'baseline-test',
    stack: ['node'],
    commands: { test: [gate('.test-ok')], lint: [gate('.lint-ok')] },
    stopGate,
  } as unknown as ProjectProfile;
}

async function touch(name: string): Promise<void> {
  await fs.writeFile(path.join(root, name), `${Math.random()}\n`);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-baseline-'));
  env = { ...process.env, KIT_STATE_DIR: path.join(root, 'kit-state') };
  await run('git', ['init', '-q'], { cwd: root });
  await run('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  await run('git', ['config', 'user.name', 'Test'], { cwd: root });
  await fs.writeFile(path.join(root, 'a.txt'), 'seed\n');
  await fs.writeFile(path.join(root, '.lint-ok'), '');
  await run('git', ['add', '.'], { cwd: root });
  await run('git', ['commit', '-q', '-m', 'seed'], { cwd: root });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('stop-gate session baseline (ADR-0052)', () => {
  it('an unchanged session tree never blocks, and the stop learns what already failed', async () => {
    await recordStopGateSessionStart(profile(), root, { env });
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('preexisting');
    expect(res.ok && res.value.feedback).toMatch(/already failed .* the stop stands/);
    expect((await readStopGateBaseline(root, env))?.failing).toEqual(['test']);
  });

  it('a failure that was already there does not block after the agent edits', async () => {
    await recordStopGateSessionStart(profile(), root, { env });
    await runStopGate(profile(), root, { env });
    await touch('docs.md');
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('preexisting');
  });

  it('a failing category the session added still blocks', async () => {
    await recordStopGateSessionStart(profile(), root, { env });
    await runStopGate(profile(), root, { env });
    await fs.rm(path.join(root, '.lint-ok'));
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('stopGate.baseline checks knows the starting point before any stop', async () => {
    const p = profile({ baseline: 'checks' });
    const start = await recordStopGateSessionStart(p, root, { env, runChecks: true });
    expect(start.ok && start.value?.failing).toEqual(['test']);
    await touch('src.ts');
    const res = await runStopGate(p, root, { env });
    expect(res.ok && res.value.verdict).toBe('preexisting');
  });

  it('without a baseline the gate blocks as before', async () => {
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('an unknown failing set after an edit blocks (the stricter direction)', async () => {
    await recordStopGateSessionStart(profile(), root, { env });
    await touch('src.ts');
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('stopGate.preexisting block keeps the pre-baseline behaviour', async () => {
    const p = profile({ preexisting: 'block' });
    await recordStopGateSessionStart(p, root, { env });
    const res = await runStopGate(p, root, { env });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('a corrupt baseline counts as none', async () => {
    const file = stopGateBaselinePath(root, env);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json');
    expect(await readStopGateBaseline(root, env)).toBeNull();
    const res = await runStopGate(profile(), root, { env });
    expect(res.ok && res.value.verdict).toBe('failed');
  });

  it('records nothing outside git (no baseline, the stricter direction)', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stop-nogit-'));
    try {
      const res = await recordStopGateSessionStart(profile(), outside, { env });
      expect(res.ok && res.value).toBeNull();
    } finally {
      await fs.rm(outside, { recursive: true, force: true });
    }
  });
});
