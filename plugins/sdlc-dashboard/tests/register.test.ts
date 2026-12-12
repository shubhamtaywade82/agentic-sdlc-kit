import { describe, expect, it } from 'vitest';
import { MockRuntime, type RegisterFn } from '@agentic-sdlc-kit/mod-sdk';
import { register } from '../hooks/register';

// The official Register type is ambient; MockRuntime types its RegisterFn
// against mod-sdk's mirror. The runtime shapes match, so bridge once here.
const load = (rt: MockRuntime) => (fn: (on: never) => void): void => rt.load(fn as RegisterFn);

describe('sdlc-dashboard register', () => {
  it('subscribes to session.start, command.run, ui.render and turn.complete', () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    for (const event of ['session.start', 'command.run', 'ui.render', 'turn.complete'] as const) {
      expect(runtime.registrationCount(event)).toBe(1);
    }
  });

  it('registers the /sdlc-dashboard command at session start', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await runtime.fire('session.start', {});
    expect(runtime.getRegisteredCommands()).toEqual([
      { name: 'sdlc-dashboard', description: 'Open the SDLC dashboard pane (read-only kit state)' },
    ]);
  });

  it('does not run the kit on a turn before the pane has been opened', async () => {
    const runtime = new MockRuntime();
    load(runtime)(register);
    await runtime.fire('turn.complete', { turnId: 'T-1' });
    expect(runtime.getProcessCalls()).toEqual([]);
  });
});
