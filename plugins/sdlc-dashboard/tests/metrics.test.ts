import { describe, expect, it } from 'vitest';
import { metricsSections } from '../src/dashboard/metrics';
import type { Section } from '../src/dashboard/model';
import type { DashboardSnapshot, ReviewRunSnapshot, RunSnapshot } from '../src/snapshot/types';
import { RUN, checkFixture, snapshotFixture, taskFixture } from './fixtures';

const REVIEW: ReviewRunSnapshot = {
  runId: 'REVIEW-1',
  stage: 'resolve',
  revision: 'abc123',
  baseRef: 'main',
  headRef: 'feature',
  counts: { total: 3, confirmedOpen: 2, hypotheses: 1, waived: 0, fixed: 1 },
  confirmedOpenBySeverity: { P0: 0, P1: 1, P2: 1, P3: 0, Nit: 0 },
  findings: [],
};

const run = (overrides: Partial<RunSnapshot>): RunSnapshot => ({ ...RUN, ...overrides });

function linesOf(sections: Section[], heading: string): string[] {
  return sections.find((s) => s.heading === heading)?.lines.map((l) => l.text) ?? [];
}

/** The text after a label on the line that starts with it; the label is matched with its trailing space. */
function valueOf(lines: readonly string[], label: string): string | undefined {
  return lines.find((l) => l.startsWith(`${label} `))?.slice(label.length).trim();
}

function withRuns(items: RunSnapshot[], status: DashboardSnapshot['runs']['status'] = 'ok'): DashboardSnapshot {
  return snapshotFixture({ runs: { status, items } });
}

describe('metrics over a read snapshot', () => {
  it('counts runs, tasks, checks and journal events from the records it was given', () => {
    const sections = metricsSections(snapshotFixture());
    expect(valueOf(linesOf(sections, 'Feature runs'), 'total')).toBe('1');
    expect(valueOf(linesOf(sections, 'Feature runs'), 'by status')).toBe(
      'pending 0 · in_progress 1 · blocked 0 · completed 0 · failed 0',
    );
    expect(valueOf(linesOf(sections, 'Tasks'), 'planned')).toBe('9');
    expect(valueOf(linesOf(sections, 'Tasks'), 'by state')).toBe(
      'verified 1 · running 1 · blocked 0 · failed 0 · pending 1 · unknown 0',
    );
    expect(valueOf(linesOf(sections, 'Checks'), 'recorded')).toBe('4');
    expect(valueOf(linesOf(sections, 'Checks'), 'verdict')).toBe('PASS 2 · FAIL 2 · not recorded 0');
    expect(valueOf(linesOf(sections, 'Checks'), 'freshness')).toBe('fresh 4 · stale 0 · unbound 0 · unavailable 0');
    expect(valueOf(linesOf(sections, 'Journal'), 'events')).toBe('12');
    expect(valueOf(linesOf(sections, 'Journal'), 'anchor')).toBe('match 1 · absent 0 · truncated 0 · not verified 0');
  });

  it('puts a stale check, an unbound check and a rejected gate each in its own bucket', () => {
    const task = taskFixture('TASK-009', {
      state: 'failed',
      checks: [
        checkFixture({ freshness: 'stale', verdict: 'FAIL', gate: 'rejected' }),
        checkFixture({ freshness: 'unbound', verdict: null }),
      ],
    });
    const sections = metricsSections(withRuns([run({ tasks: { status: 'ok', counts: { total: 1, completed: 0, running: 0, pending: 0 }, items: [task] } })]));
    const checks = linesOf(sections, 'Checks');
    expect(valueOf(checks, 'recorded')).toBe('2');
    expect(valueOf(checks, 'verdict')).toBe('PASS 0 · FAIL 1 · not recorded 1');
    expect(valueOf(checks, 'freshness')).toBe('fresh 0 · stale 1 · unbound 1 · unavailable 0');
    expect(valueOf(checks, 'rejected')).toBe('1');
    expect(valueOf(linesOf(sections, 'Tasks'), 'by state')).toBe(
      'verified 0 · running 0 · blocked 0 · failed 1 · pending 0 · unknown 0',
    );
  });

  it('reads an unread run list as UNKNOWN, never as zero', () => {
    const sections = metricsSections(snapshotFixture({
      runs: { status: 'unavailable', reason: 'kit could not read runs', items: [] },
    }));
    expect(valueOf(linesOf(sections, 'Feature runs'), 'status')).toBe('UNAVAILABLE');
    expect(valueOf(linesOf(sections, 'Feature runs'), 'total')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Tasks'), 'planned')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Checks'), 'recorded')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Journal'), 'events')).toBe('UNKNOWN');
    expect(linesOf(sections, 'Feature runs')).toContain('  reason: kit could not read runs');
  });

  it('makes a planned total UNKNOWN when one run has no loadable plan, never a partial sum', () => {
    const unloadable = run({
      tasks: { status: 'partial', reason: 'plan could not be loaded', counts: { total: null, completed: 0, running: 0, pending: null }, items: [] },
    });
    const sections = metricsSections(withRuns([RUN, unloadable]));
    expect(valueOf(linesOf(sections, 'Tasks'), 'status')).toBe('PARTIAL');
    expect(valueOf(linesOf(sections, 'Tasks'), 'planned')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Tasks'), 'pending')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Tasks'), 'completed')).toBe('4');
  });

  it('a partly read journal gives UNKNOWN events, and its anchors still count what was read', () => {
    const partial = run({
      journal: { status: 'partial', reason: 'journal tail not read', eventCount: null, anchor: null, lastEventKind: null, lastEventAt: null },
    });
    const sections = metricsSections(withRuns([RUN, partial]));
    expect(valueOf(linesOf(sections, 'Journal'), 'status')).toBe('PARTIAL');
    expect(valueOf(linesOf(sections, 'Journal'), 'events')).toBe('UNKNOWN');
    expect(valueOf(linesOf(sections, 'Journal'), 'anchor')).toBe('match 1 · absent 0 · truncated 0 · not verified 1');
  });

  it('sums review runs by stage and severity, and says that no blocking policy is applied', () => {
    const sections = metricsSections(snapshotFixture({ reviews: { status: 'ok', items: [REVIEW] } }));
    const review = linesOf(sections, 'Review runs');
    expect(valueOf(review, 'review runs')).toBe('1');
    expect(valueOf(review, 'by stage')).toBe('collect 0 · analyze 0 · resolve 1 · verify 0 · completed 0');
    expect(valueOf(review, 'confirmed open')).toBe('2');
    expect(valueOf(review, 'open by severity')).toBe('P0 0 · P1 1 · P2 1 · P3 0 · Nit 0');
    expect(valueOf(review, 'hypotheses')).toBe('1');
    expect(valueOf(review, 'waived')).toBe('0');
    expect(valueOf(review, 'fixed')).toBe('1');
    expect(review).toContain('no blocking policy is applied here: that belongs to project settings');
  });

  it('reports real zeros when the kit read an empty run list and no reviews', () => {
    const sections = metricsSections(snapshotFixture({ runs: { status: 'ok', items: [] }, reviews: { status: 'ok', items: [] } }));
    expect(valueOf(linesOf(sections, 'Feature runs'), 'total')).toBe('0');
    expect(valueOf(linesOf(sections, 'Tasks'), 'planned')).toBe('0');
    expect(valueOf(linesOf(sections, 'Review runs'), 'review runs')).toBe('0');
  });
});
