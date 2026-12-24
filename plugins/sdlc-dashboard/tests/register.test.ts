import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import type { Register } from 'claude-code';
import { register } from '../hooks/register';

// MockRuntime types its RegisterFn against mod-sdk's mirror; the hooks module is
// written to the engine's Register. The runtime shapes match, so bridge once here.
const load = (rt: MockRuntime) => (fn: Register): void => rt.load(fn as unknown as RegisterFn);
// The mirror lists fewer events than the engine (ui.close is absent) and looser
// payloads. Fired events pass through here; each payload is the engine's shape.
const fire = (rt: MockRuntime, event: string, payload: object): Promise<unknown> =>
  rt.fire(event as never, payload as never);

// The mock has no drawing surface. A test supplies the engine's answer to ui.open (a
// placement, or a throw) and a no-op invalidate, so the pane's own branches run as they
// would under the engine.
interface OpenAnswer {
  readonly isPlaced: boolean;
  readonly reason?: string;
}
function drawingSurface(rt: MockRuntime, open: () => Promise<OpenAnswer>): void {
  const ui = rt.api.ui as unknown as { open: () => Promise<OpenAnswer>; invalidate: (name: string) => void };
  ui.open = open;
  ui.invalidate = () => undefined;
}

const PANE_STATE = { plugin: 'sdlc-dashboard', key: 'pane-v2' } as const;

/** Runs the /sdlc-dashboard command and returns the text the pane reports. */
async function openPaneText(rt: MockRuntime): Promise<string> {
  const fired = (await fire(rt, 'command.run', { command: 'sdlc-dashboard' })) as { value: { text: string } };
  return fired.value.text;
}

describe('sdlc-dashboard register', () => {
  it('subscribes to each event the pane depends on, once', () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    for (const event of ['session.start', 'command.run', 'ui.render', 'ui.close', 'session.end', 'turn.complete'] as const) {
      expect(runtime.registrationCount(event as never), event).toBe(1);
    }
  });

  it('registers the /sdlc-dashboard command at session start', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await fire(runtime, 'session.start', {});
    expect(runtime.getRegisteredCommands()).toEqual([
      { name: 'sdlc-dashboard', description: 'Open the SDLC dashboard pane (read-only kit state)' },
    ]);
  });

  it('does not run the kit on a turn before the pane has been opened', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await fire(runtime, 'turn.complete', { turnId: 'T-1' });
    expect(runtime.getProcessCalls()).toEqual([]);
  });

  it('closing the pane or ending the session with it never closed runs the kit', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await fire(runtime, 'ui.close', { id: 'sdlc-dashboard', origin: 'person' });
    await fire(runtime, 'session.end', { reason: 'other' });
    expect(runtime.getProcessCalls()).toEqual([]);
  });

  it('a close of some other pane leaves this one alone', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await fire(runtime, 'ui.close', { id: 'some-other-pane', origin: 'person' });
    expect(runtime.getProcessCalls()).toEqual([]);
  });

  it('a pane the engine fails to open is closed, so a later turn does not read the kit', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    drawingSurface(runtime, async () => {
      throw new Error('no surface');
    });
    expect(await openPaneText(runtime)).toBe('SDLC dashboard could not open: no surface');
    expect(runtime.getState<{ open: boolean }>(PANE_STATE)?.open).toBe(false);
    const readsBefore = runtime.getProcessCalls().length;
    await fire(runtime, 'turn.complete', { turnId: 'T-1' });
    expect(runtime.getProcessCalls().length).toBe(readsBefore);
  });

  it('a pane the engine does not draw is closed, so a later turn does not read the kit', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    drawingSurface(runtime, async () => ({ isPlaced: false, reason: 'no terminal' }));
    expect(await openPaneText(runtime)).toBe('SDLC dashboard not drawn: no terminal');
    expect(runtime.getState<{ open: boolean }>(PANE_STATE)?.open).toBe(false);
    const readsBefore = runtime.getProcessCalls().length;
    await fire(runtime, 'turn.complete', { turnId: 'T-1' });
    expect(runtime.getProcessCalls().length).toBe(readsBefore);
  });

  it('a pane the engine draws stays open, so a later turn reads the kit', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    drawingSurface(runtime, async () => ({ isPlaced: true }));
    expect(await openPaneText(runtime)).toBe('SDLC dashboard opened.');
    expect(runtime.getState<{ open: boolean }>(PANE_STATE)?.open).toBe(true);
    const readsBefore = runtime.getProcessCalls().length;
    await fire(runtime, 'turn.complete', { turnId: 'T-2' });
    expect(runtime.getProcessCalls().length).toBe(readsBefore + 1);
  });

  it.each(['Bash', 'Monitor'])('a kit command run through %s refreshes an open pane', async (tool) => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    drawingSurface(runtime, async () => ({ isPlaced: true }));
    await openPaneText(runtime);
    const readsBefore = runtime.getProcessCalls().length;
    await fire(runtime, 'tool.call', { tool, command: 'kit status' });
    expect(runtime.getProcessCalls().length).toBe(readsBefore + 1);
  });
});
