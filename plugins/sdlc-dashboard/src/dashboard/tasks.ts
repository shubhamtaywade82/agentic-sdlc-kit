// plugins/sdlc-dashboard/src/dashboard/tasks.ts
//
// Tasks: counts of the validated plan's tasks by TDD state, plus the task the
// kit is waiting on. The per-task dependency graph needs per-task records the
// v1 snapshot does not carry, so it is not drawn here.

import type { RunSnapshot } from '../snapshot/types';
import { countText, line, reasonLine, statusLabel, statusTone, type Section } from './model';

export function tasksSections(run: RunSnapshot | null): Section[] {
  if (run === null) return [{ heading: 'Tasks', lines: [line('no feature run selected', 'dim')] }];
  const counts = run.tasks.counts;
  const target = run.taskId === undefined ? 'none (run-level action)' : `${run.taskId}${run.phase ? ` (${run.phase})` : ''}`;
  return [
    {
      heading: `Tasks · ${run.featureId}`,
      lines: [
        line(`status     ${statusLabel(run.tasks.status)}`, statusTone(run.tasks.status)),
        line(`total      ${countText(counts?.total ?? null)}`),
        line(`completed  ${countText(counts?.completed ?? null)}`),
        line(`running    ${countText(counts?.running ?? null)}`),
        line(`pending    ${countText(counts?.pending ?? null)}`),
        line(`waiting on ${target}`),
        ...reasonLine(run.tasks.reason),
      ],
    },
  ];
}
