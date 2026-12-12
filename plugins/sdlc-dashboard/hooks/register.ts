// plugins/sdlc-dashboard/hooks/register.ts
//
// Hooks adapter: wires the engine to the pure pane layers. It holds no SDLC
// logic — the kit's snapshot is the only source of values, the controller
// owns transitions, and the view model owns what is shown.

import { atom, read, update, type EngineInterface, type Register, type RenderElement } from 'claude-code';
import { renderPane, type ElementFactory, type PaneActions } from '../src/components/pane-tree';
import { buildPaneView } from '../src/dashboard/view-model';
import { choosePane, refreshPane, type PaneContext } from '../src/pane/controller';
import { COMMAND_NAME, INITIAL_PANE, PANE_ID } from '../src/pane/state';
import type { Tone } from '../src/dashboard/model';

const PANE_ATOM = atom({ plugin: 'sdlc-dashboard', key: 'pane-v1' } as const, INITIAL_PANE);

function contextFor($: EngineInterface): PaneContext {
  return {
    store: {
      read: () => read($, PANE_ATOM),
      write: async (change) => {
        await update($, PANE_ATOM, change);
      },
    },
    run: (argv) => $.process.run(argv),
    now: () => $.clock.now(),
    redraw: () => $.ui.invalidate('ui.render'),
  };
}

// The element table the surface hands out (`$.ui.resolve(e)`), typed by the
// shape this module uses. Only the props the layout sets are named.
// Only the props this layout sets; each name and literal type follows the
// engine's BoxProps, TextProps and ButtonProps (Button's `plain` is `true`).
interface Kit<E> {
  Box(props: { flexDirection: 'row' | 'column'; gap?: number; columnGap?: number; children: readonly E[] }): E;
  Text(props: { children: string[]; color?: string; dimColor?: boolean; bold?: boolean }): E;
  Button(props: { key: string; label: string; hotkey?: string; plain: true; dimColor?: boolean; onPress: () => void }): E;
}

const TONE_COLOR: Partial<Record<Tone, string>> = { pass: 'green', fail: 'red', warn: 'yellow' };

function factoryFrom<E>(kit: Kit<E>): ElementFactory<E> {
  return {
    column: (children) => kit.Box({ flexDirection: 'column', gap: 0, children }),
    row: (children) => kit.Box({ flexDirection: 'row', columnGap: 1, children }),
    text: (text, tone, bold) => {
      const color = TONE_COLOR[tone];
      return kit.Text({
        children: [text],
        ...(color !== undefined ? { color } : {}),
        ...(tone === 'dim' ? { dimColor: true } : {}),
        ...(bold === true ? { bold: true } : {}),
      });
    },
    button: ({ label, hotkey, dimmed, onPress }) =>
      kit.Button({
        key: `button-${label}`,
        label,
        ...(hotkey !== undefined ? { hotkey } : {}),
        plain: true,
        ...(dimmed ? { dimColor: true } : {}),
        onPress,
      }),
  };
}

// A press cannot wait for its refresh, so a failure is logged to the
// transcript instead of being dropped.
function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function actionsFor(ctx: PaneContext, $: EngineInterface): PaneActions {
  const report = (err: unknown): void => $.ui.log(`sdlc-dashboard: ${describe(err)}`);
  return {
    selectTab: (tab) => void choosePane(ctx, tab).catch(report),
    refresh: () => void refreshPane(ctx).catch(report),
  };
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND_NAME,
      description: 'Open the SDLC dashboard pane (read-only kit state)',
    });
    return next(e);
  });

  on('command.run', { command: COMMAND_NAME }, async ($) => {
    try {
      const opened = await $.ui.open({ id: PANE_ID, title: 'SDLC dashboard', closeOnEscape: true });
      await refreshPane(contextFor($));
      return {
        text: opened.isPlaced
          ? 'SDLC dashboard opened.'
          : 'SDLC dashboard is waiting for a wider terminal.',
      };
    } catch (err) {
      return { text: `SDLC dashboard could not open: ${describe(err)}` };
    }
  });

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
    const state = await read($, PANE_ATOM);
    const ctx = contextFor($);
    return renderPane<RenderElement>(factoryFrom<RenderElement>($.ui.resolve(e)), buildPaneView(state), actionsFor(ctx, $));
  });

  on('turn.complete', async ($, e, next) => {
    // Refresh only once the person has opened the pane this session.
    const state = await read($, PANE_ATOM);
    if (state.load.kind !== 'empty') {
      await refreshPane(contextFor($)).catch((err: unknown) => $.ui.log(`sdlc-dashboard: ${describe(err)}`));
    }
    return next(e);
  });
};
