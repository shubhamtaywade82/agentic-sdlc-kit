// plugins/sdlc-dashboard/src/pane/controller.ts
//
// Pane transitions with their effects injected: the hooks module supplies the
// state store, the process runner, the engine's agent list, the clock and the
// redraw; tests supply fakes. A refresh that finishes after a newer one started
// is discarded, so a slow read can never overwrite a fresher snapshot.

import { readAgentsState, type AgentInfoLike } from '../services/agents';
import { readDashboardSnapshot, type ProcessRunner } from '../services/kit-client';
import { applyReadResult, withAgents, withOpen, withSelectedRun, withTab, type PaneState, type Tab } from './state';

export interface PaneStore {
  read(): Promise<PaneState>;
  /** Applies `change` and resolves with the state stored. */
  write(change: (state: PaneState) => PaneState): Promise<PaneState>;
}

export interface PaneContext {
  readonly store: PaneStore;
  readonly run: ProcessRunner;
  readonly agents: () => Promise<readonly AgentInfoLike[]>;
  readonly now: () => Promise<number>;
  readonly redraw: () => void;
}

let latestRefresh = 0;

/** Reads the kit snapshot and the engine's agent list. Each can fail without the other. */
export async function refreshPane(ctx: PaneContext): Promise<void> {
  const ticket = ++latestRefresh;
  const at = await ctx.now();
  const result = await readDashboardSnapshot(ctx.run);
  const agents = await readAgentsState(ctx.agents, at);
  if (ticket !== latestRefresh) return;
  await ctx.store.write((state) => withAgents(applyReadResult(state, result, at), agents));
  ctx.redraw();
}

export async function setPaneOpen(ctx: PaneContext, open: boolean): Promise<void> {
  await ctx.store.write((state) => withOpen(state, open));
}

export async function choosePane(ctx: PaneContext, tab: Tab): Promise<void> {
  await ctx.store.write((state) => withTab(state, tab));
  ctx.redraw();
}

export async function chooseRun(ctx: PaneContext, featureId: string): Promise<void> {
  await ctx.store.write((state) => withSelectedRun(state, featureId));
  ctx.redraw();
}
