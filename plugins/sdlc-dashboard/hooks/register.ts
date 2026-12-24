// plugins/sdlc-dashboard/hooks/register.ts
//
// Hooks adapter: binds the engine to the pure pane layers and owns no SDLC
// logic. The kit snapshot is the only source of SDLC values, the controller owns
// transitions, the poller owns the timer and the view model owns what is shown.

import { atom, read, update, type EngineInterface, type Register, type RenderElement } from 'claude-code';
import { renderPane, type ElementFactory, type PaneActions } from '../src/components/pane-tree';
import type { Tone } from '../src/dashboard/model';
import { buildPaneView } from '../src/dashboard/view-model';
import { choosePane, refreshPane, setPaneOpen, type PaneContext, type PaneStore } from '../src/pane/controller';
import { createPoller, decideLive, runActivity, type PollEffects, type Poller } from '../src/pane/live';
import { COMMAND_NAME, INITIAL_PANE, PANE_ID, snapshotOf, type PaneState } from '../src/pane/state';
import { isKitCommand } from '../src/services/triggers';

// types/index.d.ts is self-contained, so it types the snapshot and the agent reading
// as `unknown`. Only src/ writes them, and storeFor restores the PaneState.
const PANE_ATOM = atom({ plugin: 'sdlc-dashboard', key: 'pane-v2' } as const, INITIAL_PANE);

// One poller per module instance. A reloaded module starts a new one, and a timer
// the old instance left armed cancels itself at its next tick (src/pane/live.ts).
const poller: Poller = createPoller();

/** The engine's Box, Text and Button with the props this pane sets. */
interface Kit {
  Box(props: {
    flexDirection: 'row' | 'column';
    gap?: number;
    columnGap?: number;
    overflowY?: 'scroll';
    children: readonly RenderElement[];
  }): RenderElement;
  Text(props: { children: string; color?: string; dimColor?: boolean; bold?: boolean }): RenderElement;
  Button(props: {
    key: string;
    label: string;
    hotkey?: string;
    plain: true;
    dimColor?: boolean;
    onPress: () => void;
  }): RenderElement;
}

const TONE_COLOR: Partial<Record<Tone, string>> = { pass: 'green', fail: 'red', warn: 'yellow' };

function factoryFrom(kit: Kit): ElementFactory<RenderElement> {
  return {
    column: (children) => kit.Box({ flexDirection: 'column', gap: 0, children }),
    // Terminal only: the one Box that scrolls inside a Pane, so the header and Refresh stay put.
    scroll: (children) => kit.Box({ flexDirection: 'column', overflowY: 'scroll', children }),
    row: (children) => kit.Box({ flexDirection: 'row', columnGap: 1, children }),
    text: (text, tone, bold) =>
      kit.Text({ children: text, color: TONE_COLOR[tone], dimColor: tone === 'dim', bold: bold === true }),
    button: ({ label, hotkey, dimmed, onPress }) =>
      kit.Button({ key: `button-${label}`, label, hotkey, plain: true, dimColor: dimmed, onPress }),
  };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Runs `work` and reports a failure to the transcript; the returned promise never rejects. */
async function logged($: EngineInterface, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (err) {
    void $.ui.log(`sdlc-dashboard: ${messageOf(err)}`);
  }
}

function storeFor($: EngineInterface): PaneStore {
  return {
    read: async () => (await read($, PANE_ATOM)) as PaneState,
    write: async (change) => (await update($, PANE_ATOM, (cur) => change(cur as PaneState))) as PaneState,
  };
}

function contextFor($: EngineInterface): PaneContext {
  return {
    store: storeFor($),
    run: (argv) => $.process.run(argv),
    agents: async () => $.agent.list(),
    now: () => $.clock.now(),
    redraw: () => void $.ui.invalidate('ui.render'),
  };
}

function pollEffects($: EngineInterface, ctx: PaneContext): PollEffects {
  return {
    every: (ms, fn) => {
      const timer = $.clock.every(ms, fn);
      return () => timer.cancel();
    },
    readLive: async () => (await ctx.store.read()).live,
    updateLive: async (fn) => (await ctx.store.write((s) => ({ ...s, live: fn(s.live) }))).live,
    refresh: async () => {
      await refreshPane(ctx);
      return runActivity(snapshotOf(await ctx.store.read()));
    },
    log: (message) => void $.ui.log(`sdlc-dashboard: ${message}`),
  };
}

/**
 * Starts polling while a run is active and stops it when none is. A paused poll
 * resumes only when asked (`resume`: the r key, the button, or a new open), so a
 * turn that ends does not restart a spent budget.
 */
async function reconcileLive($: EngineInterface, ctx: PaneContext, resume: boolean): Promise<void> {
  const state = await ctx.store.read();
  const action = decideLive(state.live, runActivity(snapshotOf(state)), resume);
  const fx = pollEffects($, ctx);
  if (action.kind === 'start') await poller.start(fx);
  if (action.kind === 'stop') await poller.stop(fx, action.reason);
}

async function refreshNow($: EngineInterface, resume: boolean): Promise<void> {
  const ctx = contextFor($);
  await refreshPane(ctx);
  await reconcileLive($, ctx, resume);
}

async function refreshIfOpen($: EngineInterface): Promise<void> {
  if ((await storeFor($).read()).open) await refreshNow($, false);
}

async function closePane($: EngineInterface, reason: string): Promise<void> {
  const ctx = contextFor($);
  await setPaneOpen(ctx, false);
  await poller.stop(pollEffects($, ctx), reason);
}

async function openPane($: EngineInterface): Promise<{ text: string }> {
  try {
    // Set before drawing, so a turn that completes while the pane opens refreshes it.
    await setPaneOpen(contextFor($), true);
    const opened = await $.ui.open({ id: PANE_ID, title: 'SDLC dashboard', closeOnEscape: true });
    if (!opened.isPlaced) {
      await closePane($, 'pane not drawn');
      return { text: `SDLC dashboard not drawn: ${opened.reason}` };
    }
    // The pane is drawn, so a failed refresh is logged rather than reported as a failed open.
    await logged($, () => refreshNow($, true));
    return { text: 'SDLC dashboard opened.' };
  } catch (err) {
    // A pane that did not draw must not stay open: refreshIfOpen would keep reading the kit for it.
    await logged($, () => closePane($, 'pane could not open'));
    return { text: `SDLC dashboard could not open: ${messageOf(err)}` };
  }
}

function actionsFor($: EngineInterface): PaneActions {
  return {
    selectTab: (tab) => void logged($, () => choosePane(contextFor($), tab)),
    refresh: () => void logged($, () => refreshNow($, true)),
  };
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND_NAME,
      description: 'Open the SDLC dashboard pane (read-only kit state)',
    });
    // A reloaded module runs this too: stopping here cancels any timer the previous
    // module left armed, and a pane that is still open resumes if a run is active.
    await logged($, async () => {
      await poller.stop(pollEffects($, contextFor($)), 'session started');
      await refreshIfOpen($);
    });
    return next(e);
  });

  on('command.run', { command: COMMAND_NAME }, async ($) => openPane($));

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
    const view = buildPaneView(await storeFor($).read());
    return renderPane<RenderElement>(factoryFrom($.ui.resolve(e)), view, actionsFor($));
  });

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE_ID) await logged($, () => closePane($, 'pane closed'));
    return next(e);
  });

  on('session.end', async ($, e, next) => {
    // Also runs when the engine unloads this plugin alone.
    await logged($, () => closePane($, 'session ended'));
    return next(e);
  });

  on('tool.call', { tool: ['Bash', 'Monitor'] }, async ($, e, next) => {
    const result = await next(e);
    if (isKitCommand(e.command)) await logged($, () => refreshIfOpen($));
    return result;
  });

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const result = await next(e);
    await logged($, () => refreshIfOpen($));
    return result;
  });

  on('turn.complete', async ($, e, next) => {
    await logged($, () => refreshIfOpen($));
    return next(e);
  });
};
