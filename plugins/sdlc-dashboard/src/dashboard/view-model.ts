// plugins/sdlc-dashboard/src/dashboard/view-model.ts
//
// Builds the whole pane from state: tab strip, live status, banner (empty /
// error / partial snapshot) and the selected tab's sections. Pure: no element API.

import { liveLine } from './live-line';
import { selectedRunOf, snapshotOf, TABS, type PaneState, type Tab } from '../pane/state';
import type { DashboardSnapshot, RunSnapshot } from '../snapshot/types';
import { activitySections } from './activity';
import { deliverySections } from './delivery';
import { evidenceSections } from './evidence';
import { line, statusLabel, statusTone, type Line, type Section } from './model';
import { metricsSections } from './metrics';
import { overviewSections } from './overview';
import { tasksSections } from './tasks';
import { workflowSections } from './workflow';

export interface TabView {
  readonly id: Tab;
  readonly label: string;
  readonly hotkey: string;
  readonly active: boolean;
}

export interface PaneView {
  readonly subtitle: string;
  readonly live: Line;
  readonly tabs: readonly TabView[];
  readonly banner: Line | null;
  readonly sections: readonly Section[];
}

const LABELS: Record<Tab, string> = {
  overview: 'Overview',
  workflow: 'Workflow',
  tasks: 'Tasks',
  evidence: 'Evidence',
  activity: 'Activity',
  metrics: 'Metrics',
  delivery: 'Delivery',
};

export function buildPaneView(state: PaneState): PaneView {
  const snapshot = snapshotOf(state);
  return {
    subtitle: subtitleOf(state, snapshot),
    live: liveLine(state),
    tabs: TABS.map((id, index) => ({ id, label: LABELS[id], hotkey: String(index + 1), active: id === state.tab })),
    banner: bannerOf(state, snapshot),
    sections: snapshot === null ? [] : sectionsFor(state, snapshot, selectedRunOf(state)),
  };
}

/** A failed read was attempted, so it is UNAVAILABLE, not unread. */
function subtitleOf(state: PaneState, snapshot: DashboardSnapshot | null): string {
  if (snapshot === null) return state.load.kind === 'error' ? 'snapshot UNAVAILABLE' : 'no snapshot read yet';
  const repo = snapshot.repository;
  // Trailing slashes are stripped first, or a root ending in "/" would end in an empty segment.
  const name = repo.root === null ? '' : (repo.root.replace(/\/+$/, '').split('/').pop() ?? '');
  const root = name === '' ? 'repository UNAVAILABLE' : name;
  return `${root} · ${repo.branch ?? 'UNKNOWN'} · ${repo.headSha?.slice(0, 12) ?? 'UNKNOWN'}`;
}

function bannerOf(state: PaneState, snapshot: DashboardSnapshot | null): Line | null {
  if (state.load.kind === 'empty') return line('UNKNOWN: no snapshot read yet (press r)', 'dim');
  if (state.load.kind === 'error') return line(`UNAVAILABLE: ${state.load.message}`, 'fail');
  if (snapshot === null) return null;
  const degraded = [snapshot.repository.status, snapshot.runs.status, snapshot.reviews.status].find((s) => s !== 'ok');
  if (degraded === undefined) return null;
  return line(`${statusLabel(degraded)}: part of the snapshot could not be read`, statusTone(degraded));
}

function sectionsFor(state: PaneState, snapshot: DashboardSnapshot, run: RunSnapshot | null): Section[] {
  switch (state.tab) {
    case 'overview':
      return overviewSections(snapshot, run);
    case 'workflow':
      return workflowSections(run);
    case 'tasks':
      return tasksSections(run);
    case 'evidence':
      return evidenceSections(run, snapshot.reviews);
    case 'activity':
      return activitySections(run, state.agents);
    case 'metrics':
      return metricsSections(snapshot);
    case 'delivery':
      return deliverySections(snapshot);
  }
}
