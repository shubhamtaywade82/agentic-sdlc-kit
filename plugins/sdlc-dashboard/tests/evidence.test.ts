import { describe, expect, it } from 'vitest';
import { CHECK_LINE_WINDOW, evidenceSections } from '../src/dashboard/evidence';
import type { Line, Section } from '../src/dashboard/model';
import type { ReviewRunSnapshot, ReviewsSnapshot, RunSnapshot } from '../src/snapshot/types';
import { RUN, checkFixture, taskFixture } from './fixtures';

const NO_REVIEWS: ReviewsSnapshot = { status: 'ok', items: [] };
const all = (sections: Section[]): Line[] => sections.flatMap((s) => s.lines);
const texts = (sections: Section[]): string[] => all(sections).map((l) => l.text);
const checkHead = (sections: Section[], taskId: string, phase: string): Line | undefined =>
  all(sections).find((l) => l.text.startsWith(`${taskId} ${phase.padEnd(8)} verdict`));
const withChecks = (checks: RunSnapshot['tasks']['items'][number]['checks']): RunSnapshot => ({
  ...RUN,
  tasks: { ...RUN.tasks, items: [taskFixture('TASK-004', { state: 'running', phase: 'green', active: true, checks })] },
});

describe('evidence checks', () => {
  it('shows every recorded check with verdict, exit, gate and freshness', () => {
    const sections = evidenceSections(RUN, NO_REVIEWS);
    expect(texts(sections)).toContain('recorded 4 check(s)');
    const red = checkHead(sections, 'TASK-001', 'red');
    expect(red?.text).toContain('verdict FAIL');
    expect(red?.text).toContain('exit non-zero (test-failure)');
    expect(red?.text).toContain('gate ok');
    expect(red?.text).toContain('fresh');
    expect(red?.tone).toBe('plain');
  });

  it('a stale check is named STALE and drawn as a warning, never as a current pass', () => {
    const stale = withChecks([checkFixture({ freshness: 'stale' })]);
    const head = checkHead(evidenceSections(stale, NO_REVIEWS), 'TASK-004', 'green');
    expect(head?.text).toContain('STALE: planned files changed after this check');
    expect(head?.text).not.toContain(' fresh');
    expect(head?.tone).toBe('warn');
  });

  it('a rejected gate is drawn as a failure', () => {
    const rejected = withChecks([checkFixture({ gate: 'rejected', status: 'passed', phase: 'red' })]);
    const head = checkHead(evidenceSections(rejected, NO_REVIEWS), 'TASK-004', 'red');
    expect(head?.text).toContain('gate REJECTED');
    expect(head?.tone).toBe('fail');
  });

  it('an unbound check says UNBOUND, and an unknown exit says UNKNOWN', () => {
    const unbound = withChecks([checkFixture({ freshness: 'unbound', exit: null })]);
    const head = checkHead(evidenceSections(unbound, NO_REVIEWS), 'TASK-004', 'green');
    expect(head?.text).toContain('UNBOUND: no fingerprint recorded');
    expect(head?.text).toContain('exit UNKNOWN');
    expect(head?.tone).toBe('dim');
  });

  it('shows the latest checks within the window and says how many were recorded', () => {
    const many = withChecks(Array.from({ length: CHECK_LINE_WINDOW + 5 }, (_, i) => checkFixture({ evidenceRef: `F.json#record=${i}` })));
    const sections = evidenceSections(many, NO_REVIEWS);
    expect(texts(sections)).toContain(`recorded ${CHECK_LINE_WINDOW + 5} check(s), showing the latest ${CHECK_LINE_WINDOW}`);
    expect(texts(sections).filter((t) => t.startsWith('    ref '))).toHaveLength(CHECK_LINE_WINDOW);
  });

  it('draws an out-of-sync checkpoint as a failure', () => {
    const drifted: RunSnapshot = { ...RUN, checkpoint: { status: 'partial', reason: 'state file differs from its checkpoint', savedAt: null, inSync: false } };
    const sections = evidenceSections(drifted, NO_REVIEWS);
    expect(all(sections)).toContainEqual({ text: 'in sync  NO', tone: 'fail' });
    expect(texts(sections)).toContain('  reason: state file differs from its checkpoint');
  });

  it('keeps showing review runs when no feature run is selected', () => {
    const review: ReviewRunSnapshot = {
      runId: 'R-7', stage: 'analyze', revision: 'abcdef0123456789abcdef', baseRef: 'main', headRef: 'feature/x',
      counts: { total: 0, confirmedOpen: 0, hypotheses: 0, waived: 0, fixed: 0 },
      confirmedOpenBySeverity: { P0: 0, P1: 0, P2: 0, P3: 0, Nit: 0 }, findings: [],
    };
    const sections = evidenceSections(null, { status: 'ok', items: [review] });
    expect(sections.map((s) => s.heading)).toEqual(['Evidence', 'Reviews', 'Review R-7 · analyze']);
  });

  it('lists confirmed open findings before the rest', () => {
    const review: ReviewRunSnapshot = {
      runId: 'R-7', stage: 'analyze', revision: 'abcdef0123456789abcdef', baseRef: 'main', headRef: 'feature/x',
      counts: { total: 2, confirmedOpen: 1, hypotheses: 0, waived: 1, fixed: 0 },
      confirmedOpenBySeverity: { P0: 0, P1: 0, P2: 1, P3: 0, Nit: 0 },
      findings: [
        { id: 'f-1', severity: 'P3', axis: 'standards', disposition: 'waived', adjudication: 'confirmed', title: 'Long name', path: 'src/a.ts', line: null },
        { id: 'f-2', severity: 'P2', axis: 'specification', disposition: 'open', adjudication: 'confirmed', title: 'Missing guard', path: 'src/b.ts', line: 12 },
      ],
    };
    const findings = texts(evidenceSections(null, { status: 'ok', items: [review] })).filter((t) => t.startsWith('f-'));
    expect(findings).toEqual([
      'f-2 P2 open confirmed src/b.ts:12  Missing guard',
      'f-1 P3 waived confirmed src/a.ts  Long name',
    ]);
  });
});
