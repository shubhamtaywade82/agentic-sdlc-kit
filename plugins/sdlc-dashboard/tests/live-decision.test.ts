// plugins/sdlc-dashboard/tests/live-decision.test.ts
import { describe, expect, it } from 'vitest';
import { decideLive, type LiveState } from '../src/pane/live';

const OFF: LiveState = { kind: 'off', generation: 1, reason: 'pane not open' };
const POLLING: LiveState = { kind: 'polling', generation: 2, remaining: 10 };
const PAUSED: LiveState = { kind: 'paused', generation: 3, reason: 'budget spent' };

describe('decideLive', () => {
  it('starts polling when a run is active and no poll is running', () => {
    expect(decideLive(OFF, 'active', false)).toEqual({ kind: 'start' });
  });

  it('resumes a paused poll only when asked, never because a read found a run', () => {
    expect(decideLive(PAUSED, 'active', false)).toEqual({ kind: 'none' });
    expect(decideLive(PAUSED, 'active', true)).toEqual({ kind: 'start' });
  });

  it('does not start a second poll over a running one', () => {
    expect(decideLive(POLLING, 'active', true)).toEqual({ kind: 'none' });
  });

  it('ends a poll, running or paused, once the complete run list shows no run', () => {
    expect(decideLive(POLLING, 'idle', false)).toEqual({ kind: 'stop', reason: 'no run in progress' });
    expect(decideLive(PAUSED, 'idle', false)).toEqual({ kind: 'stop', reason: 'no run in progress' });
  });

  it('keeps a poll going through a failed read: a failure is not a finished run', () => {
    expect(decideLive(POLLING, 'unknown', false)).toEqual({ kind: 'none' });
    expect(decideLive(PAUSED, 'unknown', true)).toEqual({ kind: 'none' });
  });

  it('replaces a stale reason on an off pane with the one the present read gives', () => {
    const stale: LiveState = { kind: 'off', generation: 4, reason: 'session started' };
    expect(decideLive(stale, 'unknown', false)).toEqual({ kind: 'stop', reason: 'run state unknown' });
    expect(decideLive(stale, 'idle', false)).toEqual({ kind: 'stop', reason: 'no run in progress' });
  });

  it('leaves an off pane alone when its reason already says so', () => {
    const idle: LiveState = { kind: 'off', generation: 4, reason: 'no run in progress' };
    expect(decideLive(idle, 'idle', false)).toEqual({ kind: 'none' });
  });
});
