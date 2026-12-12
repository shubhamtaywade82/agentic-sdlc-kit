// plugins/sdlc-dashboard/src/pane/controller.ts
//
// Pane transitions with their effects injected: the hooks module supplies
// the state store, the process runner, the clock and the redraw; tests
// supply fakes. A refresh that finishes after a newer one started is
// discarded, so a slow read can never overwrite a fresher snapshot.

import { readDashboardSnapshot, type ProcessRunner } from '../services/kit-client';
import { applyReadResult, withSelectedRun, withTab, type PaneState, type Tab } from './state';

export interface PaneStore {
  read(): Promise<PaneState>;
  write(change: (state: PaneState) => PaneState): Promise<void>;
}

export interface PaneContext {
  readonly store: PaneStore;
  readonly run: ProcessRunner;
  readonly now: () => Promise<number>;
  readonly redraw: () => void;
}

let latestRefresh = 0;

export async function refreshPane(ctx: PaneContext): Promise<void> {
  const ticket = ++latestRefresh;
  const at = await ctx.now();
  const result = await readDashboardSnapshot(ctx.run);
  if (ticket !== latestRefresh) return;
  await ctx.store.write((state) => applyReadResult(state, result, at));
  ctx.redraw();
}

export async function choosePane(ctx: PaneContext, tab: Tab): Promise<void> {
  await ctx.store.write((state) => withTab(state, tab));
  ctx.redraw();
}

export async function chooseRun(ctx: PaneContext, featureId: string): Promise<void> {
  await ctx.store.write((state) => withSelectedRun(state, featureId));
  ctx.redraw();
}
