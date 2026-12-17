// plugins/sdlc-dashboard/src/dashboard/metrics.ts
//
// Metrics: totals over the snapshot's feature runs, tasks, checks, journals and
// review runs. The kit supplies no aggregates, so every figure here is a count
// of records the kit did supply. A figure those records cannot give reads UNKNOWN.

import type {
  CheckSnapshot, DashboardSnapshot, ReviewRunSnapshot, RunSnapshot, SectionStatus, TaskCounts,
} from '../snapshot/types';
import { line, reasonLine, statusLabel, statusTone, type Line, type Section } from './model';
import { readCount, sumKnown, tally, tallyText, worstStatus } from './aggregate';

const RUN_STATUSES = ['pending', 'in_progress', 'blocked', 'completed', 'failed'] as const;
const TASK_STATES = ['verified', 'running', 'blocked', 'failed', 'pending', 'unknown'] as const;
const VERDICTS = ['PASS', 'FAIL', 'not recorded'] as const;
const FRESHNESS = ['fresh', 'stale', 'unbound', 'unavailable'] as const;
const ANCHORS = ['match', 'absent', 'truncated', 'not verified'] as const;
const STAGES = ['collect', 'analyze', 'resolve', 'verify', 'completed'] as const;
const SEVERITIES = ['P0', 'P1', 'P2', 'P3', 'Nit'] as const;

export function metricsSections(snapshot: DashboardSnapshot): Section[] {
  return [
    runsSection(snapshot),
    tasksSection(snapshot),
    checksSection(snapshot),
    journalSection(snapshot),
    reviewsSection(snapshot),
  ];
}

/**
 * The run list itself can be unread. Then no per-run figure is complete, even
 * when the list is empty, so the list's status joins the worst of the runs'.
 */
function statusAcrossRuns(snapshot: DashboardSnapshot, pick: (run: RunSnapshot) => SectionStatus): SectionStatus {
  return worstStatus([snapshot.runs.status, ...snapshot.runs.items.map(pick)]);
}

function runsSection(snapshot: DashboardSnapshot): Section {
  const { status, reason, items } = snapshot.runs;
  const byStatus = tally(RUN_STATUSES, items.map((r) => r.status));
  const questions = items.reduce((n, r) => n + r.blockingQuestions.length, 0);
  const lines: Line[] = [
    line(`status         ${statusLabel(status)}`, statusTone(status)),
    line(`total          ${readCount(status, items.length)}`),
    line(`by status      ${tallyText(status, byStatus, RUN_STATUSES)}`),
    line(`open questions ${readCount(status, questions)}`),
    ...reasonLine(reason),
  ];
  return { heading: 'Feature runs', lines };
}

function tasksSection(snapshot: DashboardSnapshot): Section {
  const runs = snapshot.runs.items;
  const status = statusAcrossRuns(snapshot, (r) => r.tasks.status);
  const counts = runs.map((r) => r.tasks.counts);
  const sumOf = (pick: (c: TaskCounts) => number | null): number | null =>
    sumKnown(counts.map((c) => (c === null ? null : pick(c))));
  const states = tally(TASK_STATES, runs.flatMap((r) => r.tasks.items.map((t) => t.state)));
  const lines: Line[] = [
    line(`status     ${statusLabel(status)}`, statusTone(status)),
    line(`planned    ${readCount(status, sumOf((c) => c.total))}`),
    line(`completed  ${readCount(status, sumOf((c) => c.completed))}`),
    line(`running    ${readCount(status, sumOf((c) => c.running))}`),
    line(`pending    ${readCount(status, sumOf((c) => c.pending))}`),
    line(`by state   ${tallyText(status, states, TASK_STATES)}`),
  ];
  return { heading: 'Tasks', lines };
}

function checksSection(snapshot: DashboardSnapshot): Section {
  const status = statusAcrossRuns(snapshot, (r) => r.tasks.status);
  const checks = snapshot.runs.items.flatMap((r) => r.tasks.items.flatMap((t) => t.checks));
  const verdicts = tally(VERDICTS, checks.map(verdictOf));
  const freshness = tally(FRESHNESS, checks.map((c) => c.freshness));
  const rejected = checks.filter((c) => c.gate === 'rejected').length;
  const lines: Line[] = [
    line(`status     ${statusLabel(status)}`, statusTone(status)),
    line(`recorded   ${readCount(status, checks.length)}`),
    line(`verdict    ${tallyText(status, verdicts, VERDICTS)}`),
    line(`freshness  ${tallyText(status, freshness, FRESHNESS)}`),
    line(`rejected   ${readCount(status, rejected)}`),
  ];
  return { heading: 'Checks', lines };
}

function verdictOf(check: CheckSnapshot): (typeof VERDICTS)[number] {
  return check.verdict ?? 'not recorded';
}

function journalSection(snapshot: DashboardSnapshot): Section {
  const runs = snapshot.runs.items;
  const status = statusAcrossRuns(snapshot, (r) => r.journal.status);
  const events = sumKnown(runs.map((r) => r.journal.eventCount));
  const anchors = tally(ANCHORS, runs.map((r) => r.journal.anchor ?? 'not verified'));
  const lines: Line[] = [
    line(`status     ${statusLabel(status)}`, statusTone(status)),
    line(`events     ${readCount(status, events)}`),
    line(`anchor     ${tallyText(status, anchors, ANCHORS)}`),
  ];
  return { heading: 'Journal', lines };
}

function reviewsSection(snapshot: DashboardSnapshot): Section {
  const { status, reason, items } = snapshot.reviews;
  const total = (pick: (r: ReviewRunSnapshot) => number): number => items.reduce((n, r) => n + pick(r), 0);
  const byStage = tally(STAGES, items.map((r) => r.stage));
  const bySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, total((r) => r.confirmedOpenBySeverity[s])]),
  ) as Record<(typeof SEVERITIES)[number], number>;
  const lines: Line[] = [
    line(`status            ${statusLabel(status)}`, statusTone(status)),
    line(`review runs       ${readCount(status, items.length)}`),
    line(`by stage          ${tallyText(status, byStage, STAGES)}`),
    line(`confirmed open    ${readCount(status, total((r) => r.counts.confirmedOpen))}`),
    line(`open by severity  ${tallyText(status, bySeverity, SEVERITIES)}`),
    line(`hypotheses        ${readCount(status, total((r) => r.counts.hypotheses))}`),
    line(`waived            ${readCount(status, total((r) => r.counts.waived))}`),
    line(`fixed             ${readCount(status, total((r) => r.counts.fixed))}`),
    line('no blocking policy is applied here: that belongs to project settings', 'dim'),
    ...reasonLine(reason),
  ];
  return { heading: 'Review runs', lines };
}
