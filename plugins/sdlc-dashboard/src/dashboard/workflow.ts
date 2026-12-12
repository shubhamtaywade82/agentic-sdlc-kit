// plugins/sdlc-dashboard/src/dashboard/workflow.ts
//
// Workflow: the lifecycle stages a feature run passes through, placed at the
// stage the kit's next action belongs to. The stage is derived from the
// required action; no stage is marked done unless the kit has passed it.

import type { RunSnapshot, WorkflowStatus } from '../snapshot/types';
import { line, type Line, type Section } from './model';

const STAGES = [
  { id: 'start', label: 'Run started' },
  { id: 'tdd', label: 'TDD implementation' },
  { id: 'verify', label: 'Final verification' },
  { id: 'done', label: 'Completed' },
] as const;

export function workflowSections(run: RunSnapshot | null): Section[] {
  if (run === null) return [{ heading: 'Lifecycle', lines: [line('no feature run selected', 'dim')] }];
  if (run.requiredAction === 'human.clarification') return [heldSection(run)];
  const current = stageIndexOf(run.requiredAction);
  if (current === null) {
    return [{ heading: 'Lifecycle', lines: [line(`${run.requiredAction}: review stages are not in this view`, 'warn')] }];
  }
  const lines: Line[] = STAGES.map((stage, index) => stageLine(stage.label, index, current, run.status));
  lines.push(line(`next     ${run.nextInvocation}`));
  return [{ heading: `Lifecycle · ${run.featureId}`, lines }];
}

// The kit holds the run here until a human answers its blocking questions. No
// stage is reached yet, so none is marked; the count is what the kit reported.
function heldSection(run: RunSnapshot): Section {
  const open = run.blockingQuestions.length;
  const noun = open === 1 ? 'question' : 'questions';
  return {
    heading: `Lifecycle · ${run.featureId}`,
    lines: [
      line(`HELD         awaiting human clarification (${open} blocking ${noun})`, 'warn'),
      line(`next     ${run.nextInvocation}`),
    ],
  };
}

function stageLine(label: string, index: number, current: number, status: WorkflowStatus): Line {
  if (index < current) return line(`DONE         ${label}`, 'pass');
  if (index === current) return line(`CURRENT      ${label} (${status})`, 'warn');
  return line(`WAITING      ${label}`, 'dim');
}

function stageIndexOf(requiredAction: RunSnapshot['requiredAction']): number | null {
  if (requiredAction === 'feature.start') return 0;
  if (requiredAction.startsWith('task.')) return 1;
  if (requiredAction === 'feature.verify') return 2;
  if (requiredAction === 'run.completed') return 3;
  return null;
}
