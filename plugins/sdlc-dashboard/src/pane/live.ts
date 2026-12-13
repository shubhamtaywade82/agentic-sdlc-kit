// plugins/sdlc-dashboard/src/pane/live.ts
//
// Bounded live refresh. The pane polls the kit only while a feature run is in
// progress and the pane is open. Four rules keep it bounded:
//   - one timer per activation; a new activation bumps the generation,
//   - a fixed budget of ticks; when it is spent, polling pauses visibly,
//   - at most one refresh in flight: a tick that fires during one is skipped,
//   - a timer whose generation is no longer current cancels itself. A reloaded
//     module or a closed pane can leave a timer behind; this is what stops it.

import type { DashboardSnapshot } from '../snapshot/types';

export const POLL_INTERVAL_MS = 2000;
/** Ticks per activation: five minutes at POLL_INTERVAL_MS. */
export const POLL_BUDGET = 150;

export type LiveState =
  | { readonly kind: 'off'; readonly generation: number; readonly reason: string }
  | { readonly kind: 'polling'; readonly generation: number; readonly remaining: number }
  | { readonly kind: 'paused'; readonly generation: number; readonly reason: string };

export const INITIAL_LIVE: LiveState = { kind: 'off', generation: 0, reason: 'pane not open' };

/**
 * What the snapshot says about the run. 'unknown' covers a missing snapshot and a
 * run list the kit could not read in full. Polling goes on through 'unknown'; only
 * a complete list with no run in progress ends it, so a failed read is never
 * reported as a finished run.
 */
export type RunActivity = 'active' | 'idle' | 'unknown';

export function runActivity(snapshot: DashboardSnapshot | null): RunActivity {
  if (snapshot === null) return 'unknown';
  if (snapshot.runs.items.some((r) => r.status === 'in_progress')) return 'active';
  return snapshot.runs.status === 'ok' ? 'idle' : 'unknown';
}

export interface PollEffects {
  /** Starts a timer every `ms`; returns the function that cancels it. */
  readonly every: (ms: number, fn: () => void) => () => void;
  readonly readLive: () => Promise<LiveState>;
  /** Applies `fn` to the stored live state and resolves with the stored result. */
  readonly updateLive: (fn: (live: LiveState) => LiveState) => Promise<LiveState>;
  /** One refresh of the pane; resolves with what the snapshot now read says about the run. */
  readonly refresh: () => Promise<RunActivity>;
  readonly log: (message: string) => void;
}

export interface Poller {
  start(fx: PollEffects): Promise<void>;
  stop(fx: PollEffects, reason: string): Promise<void>;
}

const BUDGET_REASON =
  `live refresh paused after ${POLL_BUDGET} polls (about ${(POLL_BUDGET * POLL_INTERVAL_MS) / 1000} s); press r to refresh`;
const TIMER_FAILED_REASON = 'live timer could not start';

function isActivation(live: LiveState, generation: number): boolean {
  return live.kind === 'polling' && live.generation === generation;
}

export function createPoller(): Poller {
  let cancelTimer: (() => void) | null = null;
  // The activation the armed timer belongs to. A tick from any other activation is
  // stale, and must not cancel the timer that a newer start armed.
  let timerGeneration = -1;
  let busy = false;
  // start and stop run one at a time, in call order. Overlapping starts would each
  // arm a timer, and the one overwritten in the handle would never be cancelled.
  let queue: Promise<void> = Promise.resolve();

  const exclusive = (work: () => Promise<void>): Promise<void> => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };

  const cancelAnyTimer = (): void => {
    cancelTimer?.();
    cancelTimer = null;
    timerGeneration = -1;
  };

  const cancelOwnTimer = (generation: number): void => {
    if (timerGeneration === generation) cancelAnyTimer();
  };

  async function pauseOnBudget(fx: PollEffects, generation: number): Promise<void> {
    await fx.updateLive((cur) => (isActivation(cur, generation) ? { kind: 'paused', generation, reason: BUDGET_REASON } : cur));
    cancelOwnTimer(generation);
  }

  async function refreshOnce(fx: PollEffects, generation: number): Promise<void> {
    await fx.updateLive((cur) => (isActivation(cur, generation) && cur.kind === 'polling' ? { ...cur, remaining: cur.remaining - 1 } : cur));
    const activity = await fx.refresh();
    if (activity !== 'idle') return;
    await fx.updateLive((cur) => (isActivation(cur, generation) ? { kind: 'off', generation, reason: 'no run in progress' } : cur));
    cancelOwnTimer(generation);
  }

  async function tick(fx: PollEffects, generation: number): Promise<void> {
    const live = await fx.readLive();
    if (!isActivation(live, generation)) {
      cancelOwnTimer(generation);
      return;
    }
    if (busy) return;
    if (live.kind === 'polling' && live.remaining <= 0) {
      await pauseOnBudget(fx, generation);
      return;
    }
    busy = true;
    try {
      await refreshOnce(fx, generation);
    } catch (err) {
      fx.log(`live refresh failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy = false;
    }
  }

  // A timer is retired only after the state that retires it is stored. A failed write
  // then leaves the timer armed and the state still polling, so the two still agree.
  async function startOnce(fx: PollEffects): Promise<void> {
    const live = await fx.updateLive((cur) => ({ kind: 'polling', generation: cur.generation + 1, remaining: POLL_BUDGET }));
    if (live.kind !== 'polling') return;
    cancelAnyTimer();
    const generation = live.generation;
    try {
      cancelTimer = fx.every(POLL_INTERVAL_MS, () => {
        tick(fx, generation).catch((err: unknown) => fx.log(`live tick failed: ${String(err)}`));
      });
    } catch (err) {
      // The polling state is stored before the timer is armed, so a timer that cannot start
      // must retire that state here; otherwise the pane reads as polling with nothing to refresh it.
      await fx.updateLive((cur) => (isActivation(cur, generation) ? { kind: 'off', generation, reason: TIMER_FAILED_REASON } : cur));
      throw err;
    }
    timerGeneration = generation;
  }

  async function stopOnce(fx: PollEffects, reason: string): Promise<void> {
    await fx.updateLive((cur) => ({ kind: 'off', generation: cur.generation + 1, reason }));
    cancelAnyTimer();
  }

  return {
    start: (fx) => exclusive(() => startOnce(fx)),
    stop: (fx, reason) => exclusive(() => stopOnce(fx, reason)),
  };
}

export type LiveAction =
  | { readonly kind: 'none' }
  | { readonly kind: 'start' }
  | { readonly kind: 'stop'; readonly reason: string };

const NONE: LiveAction = { kind: 'none' };
const IDLE_REASON = 'no run in progress';
const UNKNOWN_REASON = 'run state unknown';

/**
 * What the live state should do, given what the snapshot says about the run. A
 * paused poll resumes only when asked (`resume`), so a read that finds a run
 * active does not spend a new budget by itself. An off pane's reason is kept to
 * the present read, so a reason from an earlier state never reads as current.
 */
export function decideLive(live: LiveState, activity: RunActivity, resume: boolean): LiveAction {
  if (activity === 'active') {
    const start = live.kind === 'off' || (live.kind === 'paused' && resume);
    return start ? { kind: 'start' } : NONE;
  }
  if (live.kind === 'polling' || live.kind === 'paused') {
    // A failed read keeps the poll going; only a complete list with no run ends it.
    return activity === 'idle' ? { kind: 'stop', reason: IDLE_REASON } : NONE;
  }
  const reason = activity === 'idle' ? IDLE_REASON : UNKNOWN_REASON;
  return live.reason === reason ? NONE : { kind: 'stop', reason };
}
