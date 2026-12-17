import { describe, expect, it } from 'vitest';
import { buildPaneView } from '../src/dashboard/view-model';
import { liveLine } from '../src/dashboard/live-line';
import { applyReadResult, INITIAL_PANE, type PaneState, type Tab } from '../src/pane/state';
import { RUN, snapshotFixture } from './fixtures';
import type { DashboardSnapshot, RunSnapshot } from '../src/snapshot/types';

function readyWith(snapshot: DashboardSnapshot, tab: Tab = 'overview'): PaneState {
  return { ...applyReadResult(INITIAL_PANE, { ok: true, snapshot }, 1), tab };
}
function withRun(run: RunSnapshot, tab: Tab = 'overview'): PaneState {
  return readyWith(snapshotFixture({ runs: { status: 'ok', items: [run] } }), tab);
}
const texts = (view: ReturnType<typeof buildPaneView>): string[] =>
  view.sections.flatMap((s) => [s.heading, ...s.lines.map((l) => l.text)]);

describe('buildPaneView before and after a read', () => {
  it('before any read: UNKNOWN banner, no sections, no fabricated values', () => {
    const view = buildPaneView(INITIAL_PANE);
    expect(view.banner).toEqual({ text: 'UNKNOWN: no snapshot read yet (press r)', tone: 'dim' });
    expect(view.sections).toEqual([]);
    expect(view.subtitle).toBe('no snapshot read yet');
  });

  it('after a kit failure: UNAVAILABLE banner with the reason and no sections', () => {
    const state = applyReadResult(INITIAL_PANE, { ok: false, message: 'kit is not runnable: ENOENT' }, 1);
    const view = buildPaneView(state);
    expect(view.banner).toEqual({ text: 'UNAVAILABLE: kit is not runnable: ENOENT', tone: 'fail' });
    expect(view.sections).toEqual([]);
  });

  it('after a kit failure the subtitle says the snapshot is UNAVAILABLE, not unread', () => {
    const state = applyReadResult(INITIAL_PANE, { ok: false, message: 'kit is not runnable: ENOENT' }, 1);
    expect(buildPaneView(state).subtitle).toBe('snapshot UNAVAILABLE');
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

  it('names the repository when its root has a trailing slash, and says so when the root has no name', () => {
    const base = snapshotFixture();
    const withSlash = { ...base, repository: { ...base.repository, root: '/work/agentic-sdlc-kit/' } };
    expect(buildPaneView(readyWith(withSlash)).subtitle).toBe('agentic-sdlc-kit · feature/authentication · 0123456789ab');
    const noName = { ...base, repository: { ...base.repository, root: '/' } };
    expect(buildPaneView(readyWith(noName)).subtitle).toBe('repository UNAVAILABLE · feature/authentication · 0123456789ab');
  });

  it('marks partial or unavailable parts with PARTIAL / UNAVAILABLE and the reason', () => {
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

  it('a partial review list raises the banner even when the runs are complete', () => {
    const snap = snapshotFixture({ reviews: { status: 'partial', reason: 'skipped 1 review run(s)', items: [] } });
    expect(buildPaneView(readyWith(snap)).banner).toEqual({ text: 'PARTIAL: part of the snapshot could not be read', tone: 'warn' });
  });

  it('renders UNKNOWN, never zero, when the plan total is unknown', () => {
    const run: RunSnapshot = { ...RUN, tasks: { ...RUN.tasks, status: 'partial', reason: 'plan not loadable: x', counts: { total: null, completed: 2, running: 0, pending: null } } };
    const all = texts(buildPaneView(withRun(run, 'tasks')));
    expect(all).toContain('total      UNKNOWN');
    expect(all).toContain('pending    UNKNOWN');
    expect(all).toContain('completed  2');
  });

  it('shows the journal as UNKNOWN with its reason when the journal could not be read', () => {
    const run: RunSnapshot = { ...RUN, journal: { status: 'unavailable', reason: 'No journal', eventCount: null, anchor: null, lastEventKind: null, lastEventAt: null } };
    const all = texts(buildPaneView(withRun(run, 'evidence')));
    expect(all).toContain('events     UNKNOWN');
    expect(all).toContain('anchor     UNKNOWN');
    expect(all).toContain('status     UNAVAILABLE');
    expect(all).toContain('  reason: No journal');
  });

  it('marks exactly one of the seven tabs active and numbers the hotkeys', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'workflow'));
    expect(view.tabs.map((t) => `${t.hotkey}:${t.id}:${t.active ? 'on' : 'off'}`)).toEqual([
      '1:overview:off',
      '2:workflow:on',
      '3:tasks:off',
      '4:evidence:off',
      '5:activity:off',
      '6:metrics:off',
      '7:delivery:off',
    ]);
    expect(view.tabs.map((t) => t.label)).toEqual([
      'Overview', 'Workflow', 'Tasks', 'Evidence', 'Activity', 'Metrics', 'Delivery',
    ]);
  });

  it('the Metrics tab draws the cross-run sections from the same snapshot', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'metrics'));
    expect(view.sections.map((s) => s.heading)).toEqual([
      'Feature runs', 'Tasks', 'Checks', 'Journal', 'Review runs',
    ]);
    expect(texts(view).some((t) => t.startsWith('by state') && t.endsWith(
      'verified 1 · running 1 · blocked 0 · failed 0 · pending 1 · unknown 0',
    ))).toBe(true);
  });

  it('the Delivery tab draws the hand-off sections and names what the kit does not record', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'delivery'));
    expect(view.sections.map((s) => s.heading)).toEqual([
      'Repository', 'Feature runs', 'Review runs', 'Not recorded by the kit',
    ]);
    expect(texts(view).some((t) => t.startsWith('pull request') && t.includes('UNAVAILABLE'))).toBe(true);
  });
});

describe('workflow tab', () => {
  it('places the current stage from the required action and never marks later stages done', () => {
    const view = buildPaneView(readyWith(snapshotFixture(), 'workflow'));
    const lines = view.sections[0]?.lines.map((l) => l.text) ?? [];
    expect(lines[0]).toMatch(/^DONE {9}Run started/);
    expect(lines[1]).toMatch(/^CURRENT {6}TDD implementation \(in_progress\)/);
    expect(lines[2]).toMatch(/^WAITING {6}Final verification/);
  });

  it('states review stages are outside this view rather than guessing a stage', () => {
    const run: RunSnapshot = { ...RUN, requiredAction: 'review.collect', taskId: undefined, phase: undefined };
    expect(buildPaneView(withRun(run, 'workflow')).sections[0]?.lines[0]?.text).toBe('review.collect: review stages are not in this view');
  });

  it('shows a run held for human clarification as held, with the open question count', () => {
    const run: RunSnapshot = {
      ...RUN,
      requiredAction: 'human.clarification',
      taskId: undefined,
      phase: undefined,
      blockingQuestions: ['Which broker account?', 'Max loss per trade?'],
      nextInvocation: 'kit elicit FEATURE-014',
    };
    const lines = buildPaneView(withRun(run, 'workflow')).sections[0]?.lines.map((l) => l.text);
    expect(lines).toEqual([
      'HELD         awaiting human clarification (2 blocking questions)',
      'next     kit elicit FEATURE-014',
    ]);
  });

  it('a run-level action is shown without a fabricated task', () => {
    const run: RunSnapshot = { ...RUN, requiredAction: 'feature.verify', taskId: undefined, phase: undefined };
    expect(texts(buildPaneView(withRun(run, 'tasks')))).toContain('waiting on none (run-level action)');
  });
});

describe('live line', () => {
  const open = (live: PaneState['live']): PaneState => ({ ...INITIAL_PANE, open: true, live });

  it('says the pane is closed when it is', () => {
    expect(liveLine(INITIAL_PANE)).toEqual({ text: 'Live: off (pane closed)', tone: 'dim' });
  });

  it('shows the polls left while polling', () => {
    expect(liveLine(open({ kind: 'polling', generation: 1, remaining: 150 })).text).toBe(
      'Live: polling every 2 s while a run is in progress · 150 of 150 polls left',
    );
  });

  it('shows a paused poll as a warning with the reason to press r', () => {
    const line = liveLine(open({ kind: 'paused', generation: 1, reason: 'live refresh paused after 150 polls (about 300 s); press r to refresh' }));
    expect(line.tone).toBe('warn');
    expect(line.text).toContain('press r to refresh');
  });

  it('shows an off poll with its reason, never as polling', () => {
    expect(liveLine(open({ kind: 'off', generation: 2, reason: 'no run in progress' }))).toEqual({ text: 'Live: off (no run in progress)', tone: 'dim' });
  });
});
