import { describe, expect, it } from 'vitest';
import { tasksSections } from '../src/dashboard/tasks';
import type { Line, Section } from '../src/dashboard/model';
import type { RunSnapshot } from '../src/snapshot/types';
import { RUN, TASK_DONE, TASK_WAITING } from './fixtures';

const all = (sections: Section[]): Line[] => sections.flatMap((s) => s.lines);
const texts = (sections: Section[]): string[] => all(sections).map((l) => l.text);
const lineStarting = (sections: Section[], prefix: string): Line | undefined => all(sections).find((l) => l.text.startsWith(prefix));

describe('tasks view', () => {
  it('counts come from the kit and name the run target', () => {
    const t = texts(tasksSections(RUN));
    expect(t).toContain('total      9');
    expect(t).toContain('completed  4');
    expect(t).toContain('waiting on TASK-004 (green)');
  });

  it('marks the task the run waits on with ▶ and draws it bold', () => {
    expect(lineStarting(tasksSections(RUN), '▶ TASK-004')).toEqual({ text: '▶ TASK-004  RUNNING  green  Add the retry policy', tone: 'active' });
  });

  it('draws verified tasks as passing and pending tasks dim', () => {
    expect(lineStarting(tasksSections(RUN), '  TASK-001')?.tone).toBe('pass');
    expect(lineStarting(tasksSections(RUN), '  TASK-005')?.tone).toBe('dim');
  });

  it('lists each dependency and what each task is waiting on', () => {
    const t = texts(tasksSections(RUN));
    expect(t).toContain('    after TASK-001');
    expect(t).toContain('    after TASK-004');
    expect(t).toContain('    waiting on TASK-004');
  });

  it('shows dependencies of an unreadable plan entry as UNKNOWN, never as none', () => {
    const unreadable = { ...TASK_WAITING, description: null, dependencies: null, blockedBy: [] };
    const run: RunSnapshot = { ...RUN, tasks: { ...RUN.tasks, items: [unreadable] } };
    const t = texts(tasksSections(run));
    expect(t).toContain('    after UNKNOWN (plan task unavailable)');
    expect(t).toContain('  TASK-005  PENDING  -  UNKNOWN description');
  });

  it('says so when there is neither a plan nor task records', () => {
    const run: RunSnapshot = { ...RUN, tasks: { status: 'unavailable', reason: 'no plan', counts: null, items: [] } };
    expect(all(tasksSections(run))).toContainEqual({ text: 'UNKNOWN: no plan and no task records', tone: 'dim' });
  });

  it('draws an unknown count as UNKNOWN, never as zero', () => {
    const run: RunSnapshot = { ...RUN, tasks: { status: 'partial', reason: 'plan not loadable: x', counts: null, items: [TASK_DONE] } };
    expect(texts(tasksSections(run))).toContain('total      UNKNOWN');
  });

  it('invents no task rows when no run is selected', () => {
    const sections = tasksSections(null);
    expect(sections).toEqual([{ heading: 'Tasks', lines: [{ text: 'no feature run selected', tone: 'dim' }] }]);
  });
});
