import { describe, expect, it } from 'vitest';
import { buildPaneView } from '../src/dashboard/view-model';
import { INITIAL_PANE, type PaneState, type Tab } from '../src/pane/state';
import { applyReadResult } from '../src/pane/state';
import { RUN, snapshotFixture } from './fixtures';
import type { DashboardSnapshot } from '../src/snapshot/types';

function readyWith(snapshot: DashboardSnapshot, tab: Tab = 'overview'): PaneState {
  return { ...applyReadResult(INITIAL_PANE, { ok: true, snapshot }, 1), tab };
}

const texts = (view: ReturnType<typeof buildPaneView>) =>
  view.sections.flatMap((s) => [s.heading, ...s.lines.map((l) => l.text)]);

describe('buildPaneView', () => {
  it('before any read: UNKNOWN banner, no sections, no fabricated values', () => {
    const view = buildPaneView(INITIAL_PANE);
    expect(view.banner).toEqual({ text: 'UNKNOWN: no snapshot read yet (press r)', tone: 'dim' });
    expect(view.sections).toEqual([]);
    expect(view.subtitle).toBe('no snapshot read yet');
  });

  it('after a kit failure: UNAVAILABLE banner with the reason and no sections', () => {
    const state: PaneState = applyReadResult(INITIAL_PANE, { ok: false, message: 'kit is not runnable: ENOENT' }, 1);
    const view = buildPaneView(state);
    expect(view.banner).toEqual({ text: 'UNAVAILABLE: kit is not runnable: ENOENT', tone: 'fail' });
    expect(view.sections).toEqual([]);
  });

  it('overview shows real repository and run values from the snapshot', () => {
    const view = buildPaneView(readyWith(snapshotFixture()));
    const all = texts(view);
    expect(view.subtitle).toBe('agentic-sdlc-kit · feature/authentication · 0123456789ab');
    expect(all).toContain('action   task.green TASK-004 green');
    expect(all).toContain('done     4 of 9');
    expect(all).toContain('pending  4');
    expect(view.banner).toBeNull();
  });

  it('marks partial or unavailable runs and repository with PARTIAL / UNAVAILABLE and the reason', () => {
    const snap = snapshotFixture({
      repository: { status: 'unavailable', root: null, branch: null, headSha: null, reason: 'not inside a git work tree' },
      runs: { status: 'partial', reason: 'skipped 1 run(s): X: plan missing', items: [RUN] },
    });
    const view = buildPaneView(readyWith(snap));
    expect(view.banner?.text).toBe('UNAVAILABLE: part of the snapshot could not be read');
    const all = texts(view);
    expect(all).toContain('root     UNAVAILABLE');
    expect(all).toContain('  reason: not inside a git work tree');
  });

  it('renders UNKNOWN, never zero, when the plan total is unknown', () => {
    const run = { ...RUN, tasks: { status: 'partial' as const, reason: 'plan not loadable: x', counts: { total: null, completed: 2, running: 0, pending: null } } };
    const view = buildPaneView(readyWith(snapshotFixture({ runs: { status: 'ok', items: [run] } }), 'tasks'));
    const all = texts(view);
    expect(all).toContain('total      UNKNOWN');
    expect(all).toContain('pending    UNKNOWN');
    expect(all).toContain('completed  2');
  });

  it('shows the run as UNKNOWN when the journal could not be read', () => {
    const run = { ...RUN, journal: { status: 'unavailable' as const, reason: 'No journal', eventCount: null, anchor: null, lastEventKind: null, lastEventAt: null } };
    const view = buildPaneView(readyWith(snapshotFixture({ runs: { status: 'ok', items: [run] } }), 'evidence'));
    const all = texts(view);
    expect(all).toContain('events     UNKNOWN');
    expect(all).toContain('anchor     UNKNOWN');
    expect(all).toContain('UNAVAILABLE: not in snapshot schema v1');
  });

  it('marks exactly one tab active and numbers the hotkeys', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'workflow'));
    expect(view.tabs.map((t) => `${t.hotkey}:${t.id}:${t.active ? 'on' : 'off'}`)).toEqual([
      '1:overview:off',
      '2:workflow:on',
      '3:tasks:off',
      '4:evidence:off',
    ]);
  });

  it('workflow places the current stage from the required action and never marks later stages done', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'workflow'));
    const lines = view.sections[0]?.lines.map((l) => l.text) ?? [];
    expect(lines[0]).toMatch(/^DONE {9}Run started/);
    expect(lines[1]).toMatch(/^CURRENT {6}TDD implementation \(in_progress\)/);
    expect(lines[2]).toMatch(/^WAITING {6}Final verification/);
  });

  it('workflow states review stages are outside this view rather than guessing a stage', () => {
    const run = { ...RUN, requiredAction: 'review.collect' as const, taskId: undefined, phase: undefined };
    const view = buildPaneView(readyWith(snapshotFixture({ runs: { status: 'ok', items: [run] } }), 'workflow'));
    expect(view.sections[0]?.lines[0]?.text).toBe('review.collect: review stages are not in this view');
  });

  it('a run-level action is shown without a fabricated task', () => {
    const run = { ...RUN, requiredAction: 'feature.verify' as const, taskId: undefined, phase: undefined };
    const view = buildPaneView(readyWith(snapshotFixture({ runs: { status: 'ok', items: [run] } }), 'tasks'));
    expect(texts(view)).toContain('waiting on none (run-level action)');
  });
});
