// plugins/sdlc-dashboard/src/dashboard/tasks.ts
//
// Tasks: the counts, and the plan's dependency graph with each task's state as
// the kit derives it. The task the run is waiting on is drawn bold. A task
// whose plan entry is unreadable shows its dependencies as UNKNOWN, never as
// having none.

import type { RunSnapshot, TaskSnapshot, TaskState } from '../snapshot/types';
import { countText, line, reasonLine, statusLabel, statusTone, type Line, type Section, type Tone } from './model';

const STATE_TONE: Record<TaskState, Tone> = {
  verified: 'pass',
  failed: 'fail',
  blocked: 'warn',
  unknown: 'warn',
  running: 'plain',
  pending: 'dim',
};

export function tasksSections(run: RunSnapshot | null): Section[] {
  if (run === null) return [{ heading: 'Tasks', lines: [line('no feature run selected', 'dim')] }];
  return [countsSection(run), graphSection(run)];
}

function countsSection(run: RunSnapshot): Section {
  const c = run.tasks.counts;
  const target = run.taskId === undefined ? 'none (run-level action)' : `${run.taskId}${run.phase ? ` (${run.phase})` : ''}`;
  return {
    heading: `Counts · ${run.featureId}`,
    lines: [
      line(`status     ${statusLabel(run.tasks.status)}`, statusTone(run.tasks.status)),
      line(`total      ${countText(c?.total ?? null)}`),
      line(`completed  ${countText(c?.completed ?? null)}`),
      line(`running    ${countText(c?.running ?? null)}`),
      line(`pending    ${countText(c?.pending ?? null)}`),
      line(`waiting on ${target}`),
      ...reasonLine(run.tasks.reason),
    ],
  };
}

function graphSection(run: RunSnapshot): Section {
  if (run.tasks.items.length === 0) {
    return { heading: 'Task graph', lines: [line('UNKNOWN: no plan and no task records', 'dim')] };
  }
  return { heading: 'Task graph', lines: run.tasks.items.flatMap(taskLines) };
}

function taskLines(task: TaskSnapshot): Line[] {
  const marker = task.active ? '▶' : ' ';
  const phase = task.phase ?? '-';
  const description = task.description ?? 'UNKNOWN description';
  const head = line(
    `${marker} ${task.id}  ${task.state.toUpperCase()}  ${phase}  ${description}`,
    task.active ? 'active' : STATE_TONE[task.state],
  );
  return [head, line(`    after ${dependencyText(task)}`, 'dim'), ...blockedLine(task), ...reasonLine(task.reason ?? undefined)];
}

function dependencyText(task: TaskSnapshot): string {
  if (task.dependencies === null) return 'UNKNOWN (plan task unavailable)';
  return task.dependencies.length === 0 ? 'none' : task.dependencies.join(', ');
}

function blockedLine(task: TaskSnapshot): Line[] {
  return task.blockedBy.length === 0 ? [] : [line(`    waiting on ${task.blockedBy.join(', ')}`, 'warn')];
}
