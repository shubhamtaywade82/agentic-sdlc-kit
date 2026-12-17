// plugins/sdlc-dashboard/src/pane/state.ts
//
// The pane's state and its pure transitions. A failed read DROPS the last
// snapshot: showing an earlier successful read as current would present stale
// kit state as live. The pane then shows the error, nothing else.

import type { AgentsState } from '../services/agents';
import type { DashboardSnapshot, RunSnapshot } from '../snapshot/types';
import type { KitReadResult } from '../services/kit-client';
import { INITIAL_LIVE, type LiveState } from './live';

export const PANE_ID = 'sdlc-dashboard';
export const COMMAND_NAME = 'sdlc-dashboard';

// Order is the hotkey order: the first five keep their numbers across versions.
export const TABS = ['overview', 'workflow', 'tasks', 'evidence', 'activity', 'metrics', 'delivery'] as const;
export type Tab = (typeof TABS)[number];

export type LoadState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'ready'; readonly snapshot: DashboardSnapshot; readonly loadedAt: number }
  | { readonly kind: 'error'; readonly message: string; readonly at: number };

export interface PaneState {
  /** True between opening the pane and its close (or the session end). Refreshes happen only while open. */
  readonly open: boolean;
  readonly tab: Tab;
  /** Feature id shown in the run sections; null when there is no run. */
  readonly selectedRun: string | null;
  readonly load: LoadState;
  readonly agents: AgentsState;
  readonly live: LiveState;
}

export const INITIAL_PANE: PaneState = {
  open: false,
  tab: 'overview',
  selectedRun: null,
  load: { kind: 'empty' },
  agents: { kind: 'unread' },
  live: INITIAL_LIVE,
};

export function applyReadResult(prev: PaneState, result: KitReadResult, at: number): PaneState {
  if (!result.ok) {
    return { ...prev, selectedRun: null, load: { kind: 'error', message: result.message, at } };
  }
  return {
    ...prev,
    selectedRun: resolveSelection(prev.selectedRun, result.snapshot),
    load: { kind: 'ready', snapshot: result.snapshot, loadedAt: at },
  };
}

export function withAgents(prev: PaneState, agents: AgentsState): PaneState {
  return { ...prev, agents };
}

export function withOpen(prev: PaneState, open: boolean): PaneState {
  return { ...prev, open };
}

export function withTab(prev: PaneState, tab: Tab): PaneState {
  return { ...prev, tab };
}

/** Selects a run only when the current snapshot contains it; unknown ids leave state unchanged. */
export function withSelectedRun(prev: PaneState, featureId: string): PaneState {
  if (prev.load.kind !== 'ready') return prev;
  const known = prev.load.snapshot.runs.items.some((r) => r.featureId === featureId);
  return known ? { ...prev, selectedRun: featureId } : prev;
}

export function snapshotOf(state: PaneState): DashboardSnapshot | null {
  return state.load.kind === 'ready' ? state.load.snapshot : null;
}

export function selectedRunOf(state: PaneState): RunSnapshot | null {
  if (state.load.kind !== 'ready' || state.selectedRun === null) return null;
  return state.load.snapshot.runs.items.find((r) => r.featureId === state.selectedRun) ?? null;
}

function resolveSelection(previous: string | null, snapshot: DashboardSnapshot): string | null {
  const ids = snapshot.runs.items.map((r) => r.featureId);
  if (previous !== null && ids.includes(previous)) return previous;
  return ids[0] ?? null;
}
