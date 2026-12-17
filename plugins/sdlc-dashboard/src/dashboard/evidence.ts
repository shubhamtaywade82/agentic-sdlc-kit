// plugins/sdlc-dashboard/src/dashboard/evidence.ts
//
// Evidence: every recorded check with its verdict, exit, gate and freshness;
// the checkpoint; the journal chain; and the review runs. Each value is a kit
// record or is named UNKNOWN / UNAVAILABLE. A stale check is shown as stale,
// never as passing.

import type {
  CheckSnapshot, ReviewFindingSnapshot, ReviewRunSnapshot, ReviewsSnapshot, RunSnapshot, TaskSnapshot,
} from '../snapshot/types';
import { countText, line, reasonLine, statusLabel, statusTone, type Line, type Section, type Tone } from './model';

/** Checks drawn per run; the rest are counted, not dropped without a trace. */
export const CHECK_LINE_WINDOW = 40;
const FINDING_WINDOW = 10;

export function evidenceSections(run: RunSnapshot | null, reviews: ReviewsSnapshot): Section[] {
  const reviewSections = reviewsSections(reviews);
  if (run === null) return [{ heading: 'Evidence', lines: [line('no feature run selected', 'dim')] }, ...reviewSections];
  return [checksSection(run), checkpointSection(run), journalSection(run), ...reviewSections];
}

function checksSection(run: RunSnapshot): Section {
  if (run.tasks.status === 'unavailable') {
    return { heading: `Checks · ${run.featureId}`, lines: [line(`UNAVAILABLE: ${run.tasks.reason ?? 'no task records'}`, 'fail')] };
  }
  const checks = run.tasks.items.flatMap((t) => t.checks.map((c) => ({ task: t, check: c })));
  const shown = checks.slice(-CHECK_LINE_WINDOW);
  const hidden = checks.length - shown.length;
  const lines: Line[] = [
    line(`recorded ${checks.length} check(s)${hidden > 0 ? `, showing the latest ${shown.length}` : ''}`, 'dim'),
    ...shown.flatMap(({ task, check }) => checkLines(task, check)),
  ];
  if (checks.length === 0) lines.push(line('no check has been recorded for this run', 'dim'));
  return { heading: `Checks · ${run.featureId}`, lines };
}

function checkLines(task: TaskSnapshot, c: CheckSnapshot): Line[] {
  const head = `${task.id} ${c.phase.padEnd(8)} verdict ${c.verdict ?? 'UNKNOWN'}  ${exitText(c)}  ${gateText(c)}  ${freshnessText(c)}`;
  return [
    line(head, checkTone(c)),
    line(`    ref ${c.evidenceRef ?? 'UNKNOWN'}  fingerprint ${c.diffFingerprint?.slice(0, 19) ?? 'UNKNOWN'}`, 'dim'),
    ...(c.command === null ? [] : [line(`    command ${c.command.join(' ')}`, 'dim')]),
    ...reasonLine(c.reason ?? undefined),
  ];
}

function exitText(c: CheckSnapshot): string {
  if (c.exit === null) return 'exit UNKNOWN';
  return c.exit.kind === 'zero' ? 'exit 0' : `exit non-zero (${c.exit.classification})`;
}

function gateText(c: CheckSnapshot): string {
  return c.gate === 'satisfied' ? 'gate ok' : 'gate REJECTED';
}

function freshnessText(c: CheckSnapshot): string {
  switch (c.freshness) {
    case 'fresh':
      return 'fresh';
    case 'stale':
      return 'STALE: planned files changed after this check';
    case 'unbound':
      return 'UNBOUND: no fingerprint recorded';
    case 'unavailable':
      return 'freshness UNAVAILABLE';
    default:
      return 'UNKNOWN';
  }
}

function checkTone(c: CheckSnapshot): Tone {
  if (c.gate === 'rejected') return 'fail';
  if (c.freshness === 'stale') return 'warn';
  if (c.freshness === 'fresh') return 'plain';
  return 'dim';
}

function checkpointSection(run: RunSnapshot): Section {
  const cp = run.checkpoint;
  const inSync = cp.inSync === null ? 'UNKNOWN' : cp.inSync ? 'yes' : 'NO';
  return {
    heading: `Checkpoint · ${run.featureId}`,
    lines: [
      line(`status   ${statusLabel(cp.status)}`, statusTone(cp.status)),
      line(`saved    ${cp.savedAt ?? 'UNKNOWN'}`),
      line(`in sync  ${inSync}`, cp.inSync === false ? 'fail' : 'plain'),
      ...reasonLine(cp.reason),
    ],
  };
}

function journalSection(run: RunSnapshot): Section {
  const j = run.journal;
  return {
    heading: `Journal · ${run.featureId}`,
    lines: [
      line(`status     ${statusLabel(j.status)}`, statusTone(j.status)),
      line(`events     ${countText(j.eventCount)}`),
      line(`anchor     ${j.anchor ?? 'UNKNOWN'}`),
      line(`last       ${j.lastEventKind ?? 'UNKNOWN'} at ${j.lastEventAt ?? 'UNKNOWN'}`),
      ...reasonLine(j.reason),
    ],
  };
}

function reviewsSections(reviews: ReviewsSnapshot): Section[] {
  const header: Section = {
    heading: 'Reviews',
    lines: [line(`status  ${statusLabel(reviews.status)}`, statusTone(reviews.status)), ...reasonLine(reviews.reason)],
  };
  if (reviews.items.length === 0) return [header, { heading: 'Review runs', lines: [line('no review run recorded', 'dim')] }];
  return [header, ...reviews.items.map(reviewSection)];
}

function reviewSection(r: ReviewRunSnapshot): Section {
  const sev = r.confirmedOpenBySeverity;
  const findings = [...r.findings].sort(openFirst).slice(0, FINDING_WINDOW);
  return {
    heading: `Review ${r.runId} · ${r.stage}`,
    lines: [
      line(`revision ${r.revision.slice(0, 12)}  ${r.baseRef}..${r.headRef}`, 'dim'),
      line(`confirmed open ${r.counts.confirmedOpen}  hypotheses ${r.counts.hypotheses}  waived ${r.counts.waived}  fixed ${r.counts.fixed}`),
      line(`confirmed open by severity  P0 ${sev.P0}  P1 ${sev.P1}  P2 ${sev.P2}  P3 ${sev.P3}  Nit ${sev.Nit}`, sev.P0 + sev.P1 > 0 ? 'warn' : 'plain'),
      ...findings.map(findingLine),
    ],
  };
}

function openFirst(a: ReviewFindingSnapshot, b: ReviewFindingSnapshot): number {
  return Number(b.disposition === 'open' && b.adjudication === 'confirmed') - Number(a.disposition === 'open' && a.adjudication === 'confirmed');
}

function findingLine(f: ReviewFindingSnapshot): Line {
  const at = f.line === null ? f.path : `${f.path}:${f.line}`;
  return line(`${f.id} ${f.severity} ${f.disposition} ${f.adjudication} ${at}  ${f.title}`, f.severity === 'P0' || f.severity === 'P1' ? 'warn' : 'plain');
}
