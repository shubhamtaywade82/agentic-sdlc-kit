// plugins/sdlc-dashboard/src/dashboard/delivery.ts
//
// Delivery: where each feature run and review run stands for hand-off, read from
// the records the kit keeps (run status, required action, checkpoint sync,
// journal anchor, review findings). The kit records no pull request, merge,
// release or deployment state, so those lines read UNAVAILABLE, never inferred.

import type { DashboardSnapshot, ReviewRunSnapshot, RunSnapshot, WorkflowStatus } from '../snapshot/types';
import { line, reasonLine, statusLabel, statusTone, type Line, type Section, type Tone } from './model';

const NOT_RECORDED: readonly (readonly [string, string])[] = [
  ['pull request', 'the kit records no pull request state'],
  ['merge', 'the kit records no merge state'],
  ['release', 'the kit records no release or publish state'],
  ['deployment', 'the kit records no deployment state'],
];

export function deliverySections(snapshot: DashboardSnapshot): Section[] {
  return [repositorySection(snapshot), runsSection(snapshot), reviewsSection(snapshot), notRecordedSection()];
}

function repositorySection(snapshot: DashboardSnapshot): Section {
  const repo = snapshot.repository;
  const lines: Line[] = [
    line(`status   ${statusLabel(repo.status)}`, statusTone(repo.status)),
    line(`branch   ${repo.branch ?? 'UNKNOWN'}`),
    line(`HEAD     ${repo.headSha === null ? 'UNKNOWN' : repo.headSha.slice(0, 12)}`),
    ...reasonLine(repo.reason),
  ];
  return { heading: 'Repository', lines };
}

function runsSection(snapshot: DashboardSnapshot): Section {
  const runs = snapshot.runs;
  const lines: Line[] = [
    line(`status   ${statusLabel(runs.status)}`, statusTone(runs.status)),
    ...runs.items.flatMap(runLines),
    ...(runs.items.length === 0 ? [line('no feature run in this repository')] : []),
    ...reasonLine(runs.reason),
  ];
  return { heading: 'Feature runs', lines };
}

function runLines(run: RunSnapshot): Line[] {
  const target = run.taskId === undefined ? '' : ` ${run.taskId}${run.phase ? ` ${run.phase}` : ''}`;
  return [
    line(`${run.featureId}  ${run.status}`, runTone(run.status)),
    line(`  action      ${run.requiredAction}${target}`),
    line(`  checkpoint  ${checkpointText(run)}`),
    line(`  journal     ${anchorText(run)}`),
    ...run.blockingQuestions.map((q) => line(`  waiting     ${q}`, 'warn')),
  ];
}

function runTone(status: WorkflowStatus): Tone {
  if (status === 'completed') return 'pass';
  if (status === 'failed') return 'fail';
  return status === 'blocked' ? 'warn' : 'plain';
}

function checkpointText(run: RunSnapshot): string {
  if (run.checkpoint.status === 'unavailable') return 'UNAVAILABLE';
  if (run.checkpoint.inSync === null) return 'UNKNOWN';
  return run.checkpoint.inSync ? 'in sync' : 'out of sync';
}

function anchorText(run: RunSnapshot): string {
  if (run.journal.status === 'unavailable') return 'UNAVAILABLE';
  return run.journal.anchor ?? 'UNKNOWN';
}

function reviewsSection(snapshot: DashboardSnapshot): Section {
  const reviews = snapshot.reviews;
  const lines: Line[] = [
    line(`status   ${statusLabel(reviews.status)}`, statusTone(reviews.status)),
    ...reviews.items.map(reviewLine),
    ...(reviews.items.length === 0 ? [line('no review run recorded')] : []),
    ...reasonLine(reviews.reason),
  ];
  return { heading: 'Review runs', lines };
}

function reviewLine(review: ReviewRunSnapshot): Line {
  const open = review.counts.confirmedOpen;
  const text = `${review.runId}  ${review.stage}  confirmed open ${open}  hypotheses ${review.counts.hypotheses}`;
  return line(text, open > 0 ? 'warn' : 'plain');
}

function notRecordedSection(): Section {
  // Two spaces after the longest label ("pull request") keep the value column apart from it.
  const lines = NOT_RECORDED.map(([what, why]) => line(`${what.padEnd(14)}UNAVAILABLE (${why})`, 'dim'));
  return { heading: 'Not recorded by the kit', lines };
}
