// packages/cli/src/commands/stop-gate-continuation.test.ts
//
// The Stop hook holds a session that leaves a run it was working on unfinished,
// and lets every other stop stand. Which run a session works on comes from that
// session's own tool calls, under the session id the host gives every hook.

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
async function hook(root: string, flags: string | string[], payload: object): Promise<string> {
  const out: string[] = [];
  const command = createStopGateCommand(async () => JSON.stringify(payload));
  const ctx = {
    argv: [flags].flat(),
    cwd: root,
    stdout: (text: string) => out.push(text),
    stderr: () => {},
  } as unknown as CommandContext;
  expect((await command.run(ctx)).exitCode).toBe(0);
  return out.join('');
}

const sessionStart = (root: string, session = 'a') =>
  hook(root, '--session-start', { session_id: session, source: 'startup' });
const stop = (root: string, session = 'a') => hook(root, '--stop-hook', { session_id: session });

/** What the host sends after a tool call. */
const used = (root: string, toolName: string, toolInput: object, session = 'a') =>
  hook(root, '--tool-use', { session_id: session, tool_name: toolName, tool_input: toolInput });
const ran = (root: string, command: string, session = 'a') =>
  used(root, 'Bash', { command }, session);

/** Start the run the way a session does: the command runs, then the host reports it. */
async function startIn(root: string, featureId: string, session = 'a'): Promise<void> {
  await start(root, featureId);
  await ran(root, `KIT_HOST=claude-code kit feature ${featureId} start`, session);
}

describe('kit stop-gate --stop-hook with an unfinished run', () => {
  it('holds the stop and names the next step', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await startIn(root, featureId);

    const out = await stop(root);

    expect(out).toContain('"decision":"block"');
    expect(out).toContain('task.red TASK-001');
    expect(out).toContain(`kit feature ${featureId} red TASK-001`);
    expect(out).toMatch(/do not ask whether to continue/i);
  });

  it('records the run when the hook also passes --session-start for older kits', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);

    await hook(root, ['--session-start', '--tool-use'], {
      session_id: 'a',
      tool_name: 'Bash',
      tool_input: { command: `kit feature ${featureId} start` },
    });

    expect(await stop(root)).toContain('"decision":"block"');
  });

  it('lets the stop stand for a run this session never touched', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);

    expect(await stop(root)).toBe('');
  });

  it('holds only the session that works on the run, in a shared checkout', async () => {
    const { root, featureId } = await project();
    await sessionStart(root, 'a');
    await sessionStart(root, 'b');
    await startIn(root, featureId, 'b');

    expect(await stop(root, 'a')).toBe('');
    expect(await stop(root, 'b')).toContain('"decision":"block"');
  });

  it.each([
    ['mcp__kit__kit_workflow', { operation: 'advance' }],
    ['mcp__plugin_kit_kit__kit_phase', { taskId: 'TASK-001', phase: 'red' }],
  ])('counts work done through %s', async (tool, input) => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);
    await used(root, tool, { featureId, ...input });

    expect(await stop(root)).toContain('"decision":"block"');
  });

  it('does not count reading a run as working on it', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await start(root, featureId);
    await ran(root, `kit next ${featureId} --json && kit feature ${featureId} status`);
    await used(root, 'mcp__kit__kit_workflow', { featureId, operation: 'status' });

    expect(await stop(root)).toBe('');
  });

  it('writes nothing for a command that names no run of this project', async () => {
    const { root } = await project();

    expect(await ran(root, 'kit feature NOPE-404 green TASK-001')).toBe('');

    const state = path.join(root, '.ai-kit', 'state', 'stop-gate-sessions');
    await expect(fs.access(state)).rejects.toThrow();
  });

  it('gives up after the same step has been asked for three times', async () => {
    const { root, featureId } = await project();
    await sessionStart(root);
    await startIn(root, featureId);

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
