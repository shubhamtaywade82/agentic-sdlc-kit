import { describe, expect, it } from 'vitest';
import { deliverySections } from '../src/dashboard/delivery';
import type { Line, Section } from '../src/dashboard/model';
import type { ReviewRunSnapshot, RunSnapshot } from '../src/snapshot/types';
import { RUN, snapshotFixture } from './fixtures';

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

function linesOf(sections: Section[], heading: string): Line[] {
  const found = sections.find((s) => s.heading === heading);
  if (found === undefined) throw new Error(`no section named ${heading}`);
  return [...found.lines];
}

function lineStarting(lines: readonly Line[], start: string): Line | undefined {
  return lines.find((l) => l.text.startsWith(start));
}

describe('delivery over a read snapshot', () => {
  it('shows each feature run with its status, action, checkpoint sync and journal anchor', () => {
    const runs = linesOf(deliverySections(snapshotFixture()), 'Feature runs');
    expect(lineStarting(runs, 'FEATURE-014')?.text).toBe('FEATURE-014  in_progress');
    expect(lineStarting(runs, '  action')?.text).toContain('task.green TASK-004 green');
    expect(lineStarting(runs, '  checkpoint')?.text).toContain('in sync');
    expect(lineStarting(runs, '  journal')?.text).toContain('match');
  });

  it('a completed run with an out-of-sync checkpoint reads as a pass, and the checkpoint says out of sync', () => {
    const done = run({
      status: 'completed',
      requiredAction: 'run.completed',
      checkpoint: { status: 'ok', savedAt: null, inSync: false },
    });
    const runs = linesOf(deliverySections(snapshotFixture({ runs: { status: 'ok', items: [done] } })), 'Feature runs');
    expect(lineStarting(runs, 'FEATURE-014')?.tone).toBe('pass');
    expect(lineStarting(runs, '  checkpoint')?.text).toContain('out of sync');
  });

  it('a blocked run and each waiting question are warnings, so the person sees what is holding the run', () => {
    const waiting = run({
      status: 'blocked',
      requiredAction: 'human.clarification',
      blockingQuestions: ['Does the change touch authentication?'],
    });
    const runs = linesOf(deliverySections(snapshotFixture({ runs: { status: 'ok', items: [waiting] } })), 'Feature runs');
    expect(lineStarting(runs, 'FEATURE-014')?.tone).toBe('warn');
    expect(lineStarting(runs, '  waiting')?.text).toContain('Does the change touch authentication?');
    expect(lineStarting(runs, '  waiting')?.tone).toBe('warn');
  });

  it('an unavailable checkpoint or journal reads UNAVAILABLE, never a guessed sync state', () => {
    const blind = run({
      checkpoint: { status: 'unavailable', reason: 'checkpoint refused', savedAt: null, inSync: null },
      journal: { status: 'unavailable', reason: 'journal not read', eventCount: null, anchor: null, lastEventKind: null, lastEventAt: null },
    });
    const runs = linesOf(deliverySections(snapshotFixture({ runs: { status: 'ok', items: [blind] } })), 'Feature runs');
    expect(lineStarting(runs, '  checkpoint')?.text).toContain('UNAVAILABLE');
    expect(lineStarting(runs, '  journal')?.text).toContain('UNAVAILABLE');
  });

  it('review runs with confirmed open findings are warnings and show the counts', () => {
    const reviews = linesOf(deliverySections(snapshotFixture({ reviews: { status: 'ok', items: [REVIEW] } })), 'Review runs');
    const review = lineStarting(reviews, 'REVIEW-1');
    expect(review?.text).toBe('REVIEW-1  resolve  confirmed open 2  hypotheses 1');
    expect(review?.tone).toBe('warn');
  });

  it('names the four things the kit does not record, each as UNAVAILABLE with its reason', () => {
    const notRecorded = linesOf(deliverySections(snapshotFixture()), 'Not recorded by the kit');
    expect(notRecorded).toHaveLength(4);
    expect(notRecorded.every((l) => l.text.includes('UNAVAILABLE'))).toBe(true);
    expect(notRecorded.map((l) => l.text).join('\n')).toContain('the kit records no pull request state');
    expect(notRecorded.every((l) => l.tone === 'dim')).toBe(true);
  });

  it('an empty run list says so, and an unread repository reads UNAVAILABLE with UNKNOWN branch and HEAD', () => {
    const sections = deliverySections(snapshotFixture({
      runs: { status: 'ok', items: [] },
      repository: { status: 'unavailable', root: null, branch: null, headSha: null, reason: 'not a git repository' },
    }));
    expect(linesOf(sections, 'Feature runs').map((l) => l.text)).toContain('no feature run in this repository');
    const repo = linesOf(sections, 'Repository').map((l) => l.text);
    expect(repo.some((t) => t.startsWith('status') && t.endsWith('UNAVAILABLE'))).toBe(true);
    expect(repo.some((t) => t.startsWith('branch') && t.endsWith('UNKNOWN'))).toBe(true);
    expect(repo).toContain('  reason: not a git repository');
  });
});
