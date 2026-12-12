// plugins/sdlc-dashboard/src/dashboard/overview.ts
//
// Overview: where the repository is, which run is selected, and what the
// kit's next permitted action is. Every value is a snapshot field.

import type { DashboardSnapshot, RunSnapshot } from '../snapshot/types';
import { countText, line, reasonLine, statusLabel, statusTone, type Line, type Section } from './model';

export function overviewSections(snapshot: DashboardSnapshot, run: RunSnapshot | null): Section[] {
  return [repositorySection(snapshot), runSection(snapshot, run), progressSection(run)];
}

function repositorySection(snapshot: DashboardSnapshot): Section {
  const repo = snapshot.repository;
  const lines: Line[] = [
    line(`status   ${statusLabel(repo.status)}`, statusTone(repo.status)),
    line(`root     ${repo.root ?? 'UNAVAILABLE'}`),
    line(`branch   ${repo.branch ?? 'UNKNOWN'}`),
    line(`HEAD     ${repo.headSha === null ? 'UNKNOWN' : repo.headSha.slice(0, 12)}`),
    ...reasonLine(repo.reason),
  ];
  return { heading: 'Repository', lines };
}

function runSection(snapshot: DashboardSnapshot, run: RunSnapshot | null): Section {
  if (run === null) {
    const lines: Line[] = [
      line(`runs     ${statusLabel(snapshot.runs.status)}`, statusTone(snapshot.runs.status)),
      line('no feature run in this repository'),
      ...reasonLine(snapshot.runs.reason),
    ];
    return { heading: 'Run', lines };
  }
  const target = run.taskId === undefined ? '' : ` ${run.taskId}${run.phase ? ` ${run.phase}` : ''}`;
  const lines: Line[] = [
    line(`run      ${run.featureId} (${run.status})`),
    line(`action   ${run.requiredAction}${target}`),
    line(`next     ${run.nextInvocation}`),
    ...run.blockingQuestions.map((q) => line(`waiting  ${q}`, 'warn')),
  ];
  return { heading: 'Run', lines };
}

function progressSection(run: RunSnapshot | null): Section {
  if (run === null) return { heading: 'Progress', lines: [line('UNKNOWN', 'dim')] };
  const counts = run.tasks.counts;
  const lines: Line[] = [
    line(`tasks    ${statusLabel(run.tasks.status)}`, statusTone(run.tasks.status)),
    line(`done     ${countText(counts?.completed ?? null)} of ${countText(counts?.total ?? null)}`),
    line(`running  ${countText(counts?.running ?? null)}`),
    line(`pending  ${countText(counts?.pending ?? null)}`),
    ...reasonLine(run.tasks.reason),
  ];
  return { heading: 'Progress', lines };
}
