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
});
