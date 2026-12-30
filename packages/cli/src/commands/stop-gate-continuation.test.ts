// packages/cli/src/commands/stop-gate-continuation.test.ts
//
// The Stop hook holds a session that leaves a run it was working on unfinished,
// and lets every other stop stand.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startFeatureRun } from '@agentic-sdlc-kit/core';
import { buildOrchestrationFixture, markerPath } from '../application/agent/test-fixture.js';
import { createStopGateCommand } from './stop-gate.js';
import type { CommandContext } from './types.js';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

/** A project whose checks pass, so only the unfinished run can hold the stop. */
async function project(extraProfile = ''): Promise<{ root: string; featureId: string }> {
  const fixture = await buildOrchestrationFixture();
  roots.push(fixture.root);
  for (const id of fixture.taskIds) await fs.writeFile(markerPath(fixture.root, id), 'done\n');
  if (extraProfile) {
    await fs.appendFile(path.join(fixture.root, '.ai-kit', 'project.yml'), extraProfile);
  }
  return fixture;
}

async function start(root: string, featureId: string): Promise<void> {
  const res = await startFeatureRun({ projectRoot: root, featureId, actor: { kind: 'kit' } });
  if (!res.ok) throw new Error(res.error.message);
}

/** Run one hook mode and return what it printed. */
async function hook(root: string, flag: string, payload: object): Promise<string> {
  const out: string[] = [];
  const command = createStopGateCommand(async () => JSON.stringify(payload));
  const ctx = {
    argv: [flag],
    cwd: root,
    stdout: (text: string) => out.push(text),
    stderr: () => {},
  } as unknown as CommandContext;
  expect((await command.run(ctx)).exitCode).toBe(0);
  return out.join('');
}

const sessionStart = (root: string) =>
  hook(root, '--session-start', { session_id: 'a', source: 'startup' });
const stop = (root: string) => hook(root, '--stop-hook', { session_id: 'a' });

describe('kit stop-gate --stop-hook with an unfinished run', () => {
  it('holds the stop and names the next step', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);

    const out = await stop(root);

    expect(out).toContain('"decision":"block"');
    expect(out).toContain('task.red TASK-001');
    expect(out).toContain(`kit feature ${featureId} red TASK-001`);
    expect(out).toMatch(/do not ask whether to continue/i);
  });

  it('lets the stop stand for a run this session never touched', async () => {
    const { root, featureId } = await project();
    await start(root, featureId);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await sessionStart(root);

    expect(await stop(root)).toBe('');
  });

  it('gives up after the same step has been asked for three times', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);

    for (let i = 0; i < 3; i += 1) expect(await stop(root)).toContain('"decision":"block"');
    expect(await stop(root)).toBe('');
  });

  it('can be turned off with stopGate.continueRun', async () => {
    const { root, featureId } = await project('stopGate:\n  continueRun: false\n');
    await sessionStart(root);
    await start(root, featureId);

    expect(await stop(root)).toBe('');
  });

  it('lets the stop stand when the session is unknown', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);

    expect(await hook(root, '--stop-hook', {})).toBe('');
  });
});
