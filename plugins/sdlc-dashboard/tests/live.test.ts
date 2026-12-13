// tests/live.test.ts — the poller against a fake clock and fake store. Every
// rule of bounded live refresh is pinned here: one timer per activation, the
// budget, single flight, self-cancel of timers from an earlier activation, and
// that a failed read never reads as a finished run.

import { describe, expect, it } from 'vitest';
import {
  createPoller, INITIAL_LIVE, POLL_BUDGET, POLL_INTERVAL_MS, runActivity, type LiveState, type PollEffects, type RunActivity,
} from '../src/pane/live';
import { RUN, snapshotFixture } from './fixtures';

interface Timer { readonly fn: () => void; cancelled: boolean }

function world(opts: { activity?: RunActivity } = {}) {
  const w = {
    live: INITIAL_LIVE as LiveState,
    timers: [] as Timer[],
    refreshes: 0,
    activity: opts.activity ?? ('active' as RunActivity),
    gate: null as Promise<void> | null,
    fail: false,
    logs: [] as string[],
  };
  const fx: PollEffects = {
    every: (ms, fn) => {
      expect(ms).toBe(POLL_INTERVAL_MS);
      const timer: Timer = { fn, cancelled: false };
      w.timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    readLive: async () => w.live,
    updateLive: async (fn) => (w.live = fn(w.live)),
    refresh: async () => {
      w.refreshes += 1;
      if (w.gate !== null) await w.gate;
      if (w.fail) throw new Error('kit is not runnable');
      return w.activity;
    },
    log: (message) => w.logs.push(message),
  };
  return { w, fx };
}

/**
 * Lets every queued microtask run, so an awaited tick completes before the next fire.
 * (setImmediate is a Node global the engine's type set does not declare.)
 */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
};
const liveTimers = (w: { timers: Timer[] }): Timer[] => w.timers.filter((t) => !t.cancelled);
/** Effects whose store write throws when the state it would store satisfies `when`. */
const writesFailing = (fx: PollEffects, when: (next: LiveState) => boolean): PollEffects => ({
  ...fx,
  updateLive: (fn) =>
    fx.updateLive((cur) => {
      const next = fn(cur);
      if (when(next)) throw new Error('store unavailable');
      return next;
    }),
});

describe('bounded live refresh', () => {
  it('start arms exactly one timer at the poll interval, polling with the full budget', async () => {
    const { w, fx } = world();
    await createPoller().start(fx);
    expect(liveTimers(w)).toHaveLength(1);
    expect(w.live).toEqual({ kind: 'polling', generation: 1, remaining: POLL_BUDGET });
  });

  it('each tick refreshes once and spends one poll from the budget', async () => {
    const { w, fx } = world();
    await createPoller().start(fx);
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.refreshes).toBe(1);
    expect(w.live).toMatchObject({ kind: 'polling', remaining: POLL_BUDGET - 1 });
  });

  it('stop cancels the timer and turns polling off with its reason', async () => {
    const { w, fx } = world();
    const poller = createPoller();
    await poller.start(fx);
    await poller.stop(fx, 'pane closed');
    expect(w.timers[0]!.cancelled).toBe(true);
    expect(w.live).toEqual({ kind: 'off', generation: 2, reason: 'pane closed' });
  });

  it('a timer from an earlier activation cancels itself on its next tick and never refreshes', async () => {
    // A reloaded module starts with no timer handle, but the old timer may still fire.
    const { w, fx } = world();
    await createPoller().start(fx);
    await createPoller().stop(fx, 'reloaded');
    w.timers[0]!.fn();
    await settle();
    expect(w.refreshes).toBe(0);
    expect(w.timers[0]!.cancelled).toBe(true);
    expect(w.live).toMatchObject({ kind: 'off', reason: 'reloaded' });
  });

  it('when the budget is spent, the next tick pauses with a visible reason and does not refresh', async () => {
    const { w, fx } = world();
    await createPoller().start(fx);
    for (let i = 0; i < POLL_BUDGET; i++) {
      liveTimers(w)[0]!.fn();
      await settle();
    }
    expect(w.refreshes).toBe(POLL_BUDGET);
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.refreshes).toBe(POLL_BUDGET);
    expect(w.live).toMatchObject({ kind: 'paused' });
    expect((w.live as { reason: string }).reason).toContain('press r to refresh');
    expect(liveTimers(w)).toHaveLength(0);
  });

  it('a tick that fires while a refresh is still in flight is skipped, not queued', async () => {
    const { w, fx } = world();
    let release = (): void => undefined;
    w.gate = new Promise<void>((resolve) => (release = resolve));
    await createPoller().start(fx);
    liveTimers(w)[0]!.fn();
    await settle();
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.refreshes).toBe(1);
    release();
    w.gate = null;
    await settle();
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.refreshes).toBe(2);
  });

  it('when the run is idle after a refresh, polling turns off and its timer is cancelled', async () => {
    const { w, fx } = world({ activity: 'idle' });
    await createPoller().start(fx);
    liveTimers(w)[0]!.fn();
    await settle();
    // The activation ends under its own generation: only a polling state keeps a
    // timer alive, so an orphan from this activation already finds itself stopped.
    expect(w.live).toEqual({ kind: 'off', generation: 1, reason: 'no run in progress' });
    expect(w.timers[0]!.cancelled).toBe(true);
  });

  it('an unknown run state keeps polling: a failed read is never reported as a finished run', async () => {
    const { w, fx } = world({ activity: 'unknown' });
    await createPoller().start(fx);
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.live).toMatchObject({ kind: 'polling', remaining: POLL_BUDGET - 1 });
    expect(liveTimers(w)).toHaveLength(1);
  });

  it('a failed refresh is logged and does not stop polling', async () => {
    const { w, fx } = world();
    w.fail = true;
    await createPoller().start(fx);
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.logs).toEqual(['live refresh failed: kit is not runnable']);
    expect(w.live).toMatchObject({ kind: 'polling', remaining: POLL_BUDGET - 1 });
  });

  it('a tick from an earlier activation that finds a newer one running does not cancel the newer timer', async () => {
    // The first timer's tick was dispatched before its cancel landed, so it runs after activation 3 started.
    const { w, fx } = world();
    const poller = createPoller();
    await poller.start(fx);
    await poller.stop(fx, 'pane closed');
    await poller.start(fx);
    w.timers[0]!.fn();
    await settle();
    expect(w.timers[1]!.cancelled).toBe(false);
    expect(w.refreshes).toBe(0);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 3 });
  });

  it('a refresh from an earlier activation that finds the run idle leaves the newer timer running', async () => {
    // Activation 1's refresh is still in flight when activation 3 starts; it then reads an idle run.
    const { w, fx } = world();
    const poller = createPoller();
    let release = (): void => undefined;
    await poller.start(fx);
    w.gate = new Promise<void>((resolve) => (release = resolve));
    liveTimers(w)[0]!.fn();
    await settle();
    await poller.stop(fx, 'pane closed');
    await poller.start(fx);
    w.activity = 'idle';
    release();
    await settle();
    expect(w.timers[1]!.cancelled).toBe(false);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 3 });
  });

  it('a budget pause from an earlier activation leaves the newer activation polling', async () => {
    // Activation 1 reads its budget as spent and waits; activation 3 starts before its pause lands.
    const { w, fx } = world();
    const poller = createPoller();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const paused: PollEffects = {
      ...fx,
      readLive: async () => {
        const seen = w.live;
        await gate;
        return seen;
      },
    };
    await poller.start(paused);
    w.live = { kind: 'polling', generation: 1, remaining: 0 };
    liveTimers(w)[0]!.fn();
    await settle();
    await poller.stop(fx, 'pane closed');
    await poller.start(fx);
    release();
    await settle();
    expect(liveTimers(w)).toHaveLength(1);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 3 });
  });

  it('two overlapping starts leave one timer armed: the earlier one is cancelled, not orphaned', async () => {
    // Each write is held until released, so both starts are in flight at once.
    const { w, fx } = world();
    const releases: Array<() => void> = [];
    const held: PollEffects = {
      ...fx,
      updateLive: (fn) => new Promise<LiveState>((resolve) => releases.push(() => resolve(fx.updateLive(fn)))),
    };
    const poller = createPoller();
    const first = poller.start(held);
    const second = poller.start(held);
    await settle();
    // Starts are serialized: the second write is not issued until the first has armed its timer.
    expect(releases).toHaveLength(1);
    releases[0]!();
    await settle();
    expect(releases).toHaveLength(2);
    releases[1]!();
    await Promise.all([first, second]);
    await settle();
    expect(w.timers[0]!.cancelled).toBe(true);
    expect(liveTimers(w)).toHaveLength(1);
    expect(liveTimers(w)[0]).toBe(w.timers[1]);
    expect(w.live).toEqual({ kind: 'polling', generation: 2, remaining: POLL_BUDGET });
  });

  it('a stop whose write fails keeps its timer armed, so the stored polling state still has one', async () => {
    const { w, fx } = world();
    const poller = createPoller();
    await poller.start(fx);
    await expect(poller.stop(writesFailing(fx, (next) => next.kind === 'off'), 'pane closed')).rejects.toThrow('store unavailable');
    expect(w.timers[0]!.cancelled).toBe(false);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 1 });
  });

  it('a start whose write fails leaves the armed timer and the stored state untouched', async () => {
    const { w, fx } = world();
    const poller = createPoller();
    await poller.start(fx);
    await expect(poller.start(writesFailing(fx, (next) => next.kind === 'polling'))).rejects.toThrow('store unavailable');
    expect(w.timers[0]!.cancelled).toBe(false);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 1 });
  });

  it('a budget pause whose write fails keeps the timer armed, so the stored polling state still has one', async () => {
    const { w, fx } = world();
    await createPoller().start(writesFailing(fx, (next) => next.kind === 'paused'));
    w.live = { kind: 'polling', generation: 1, remaining: 0 };
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.timers[0]!.cancelled).toBe(false);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 1, remaining: 0 });
  });

  it('an idle turn-off whose write fails keeps the timer armed while the state still polls', async () => {
    const { w, fx } = world({ activity: 'idle' });
    await createPoller().start(writesFailing(fx, (next) => next.kind === 'off'));
    liveTimers(w)[0]!.fn();
    await settle();
    expect(w.timers[0]!.cancelled).toBe(false);
    expect(w.live).toMatchObject({ kind: 'polling', generation: 1 });
  });

  it('a timer that cannot be armed retires the stored polling state, so the pane never reads as polling with nothing behind it', async () => {
    const { w, fx } = world();
    const unarmable: PollEffects = {
      ...fx,
      every: () => {
        throw new Error('clock unavailable');
      },
    };
    await expect(createPoller().start(unarmable)).rejects.toThrow('clock unavailable');
    expect(liveTimers(w)).toHaveLength(0);
    expect(w.live).toMatchObject({ kind: 'off', reason: 'live timer could not start' });
  });
});

describe('runActivity', () => {
  it('is unknown with no snapshot held, so a failed read is never read as idle', () => {
    expect(runActivity(null)).toBe('unknown');
  });

  it('is active when any run in the snapshot is in progress', () => {
    expect(runActivity(snapshotFixture())).toBe('active');
  });

  it('is idle only when the run list is complete and no run is in progress', () => {
    expect(runActivity(snapshotFixture({ runs: { status: 'ok', items: [{ ...RUN, status: 'completed' }] } }))).toBe('idle');
  });

  it('is unknown when the run list is partial and holds no active run', () => {
    const partial = snapshotFixture({ runs: { status: 'partial', reason: 'skipped 1 run(s)', items: [{ ...RUN, status: 'completed' }] } });
    expect(runActivity(partial)).toBe('unknown');
  });

  it('stays active when a partial list still shows an in-progress run', () => {
    const partial = snapshotFixture({ runs: { status: 'partial', reason: 'skipped 1 run(s)', items: [RUN] } });
    expect(runActivity(partial)).toBe('active');
  });
});
