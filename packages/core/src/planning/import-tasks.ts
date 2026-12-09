// packages/core/src/planning/import-tasks.ts
//
// Converts a GitHub Spec Kit or OpenSpec tasks.md into an ImplementationPlan. Neither tool records a
// verification command, acceptance criteria, scope or risk, so every task gets the one verification
// the caller names, its own description as the criterion, and the conservative defaults below.

import {
  Errors,
  type DependencyEdge,
  type ImplementationPlan,
  type Result,
  type Task,
} from '@agentic-sdlc-kit/contracts';
import { validatePlan } from './validator.js';

export interface TasksImportOptions {
  readonly id: string;
  /** The argv every imported task is verified with, for example the project's test command. */
  readonly verify: readonly string[];
}

export interface ImportedPlan {
  readonly plan: ImplementationPlan;
  /** Tasks already ticked in the source; they are not part of the plan. */
  readonly skippedDone: number;
}

const FEATURE_ID = /^[A-Z]+-\d{3,}$/;
const TASK_LINE = /^\s*[-*]\s+\[( |x|X)\]\s+(.+)$/;
const LEADING_NUMBER = /^(?:T\d+|\d+(?:\.\d+)*\.?)\s+/;
const PARALLEL = /\[P\]/;
const MARKERS = /\[(?:P|US\d+)\]\s*/g;
const FILE_PATH = /[\w.-]+(?:\/[\w.-]+)+\.\w+|(?<![\w/])\.[\w-]+\.\w+/g;

interface Item {
  readonly description: string;
  readonly parallel: boolean;
}

function parseItems(markdown: string): { open: Item[]; done: number } {
  const open: Item[] = [];
  let done = 0;
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const match = TASK_LINE.exec(line);
    if (match === null) continue;
    if (match[1] !== ' ') {
      done += 1;
      continue;
    }
    const text = match[2]!.trim();
    const description = text.replace(LEADING_NUMBER, '').replace(MARKERS, '').trim();
    if (description !== '') open.push({ description, parallel: PARALLEL.test(text) });
  }
  return { open, done };
}

/** A sequential task waits for the previous sequential task and the [P] tasks after it; a [P] task waits for the last sequential one. */
function buildTasks(items: readonly Item[], verify: readonly string[]): Task[] {
  const ids = items.map((_, i) => `TASK-${String(i + 1).padStart(3, '0')}`);
  let barrier = -1;
  return items.map((item, i) => {
    const dependencies = item.parallel
      ? ids.slice(Math.max(barrier, 0), barrier === -1 ? 0 : barrier + 1)
      : ids.slice(Math.max(barrier, 0), i);
    if (!item.parallel) barrier = i;
    return {
      id: ids[i]!,
      description: item.description,
      acceptanceCriteria: [item.description],
      verification: { command: [...verify], expectedStatus: 'passed' },
      dependencies,
      likelyFiles: item.description.replace(/`/g, '').match(FILE_PATH) ?? [],
      estimatedScope: 's',
      risk: 'medium',
    };
  });
}

function buildEdges(tasks: readonly Task[]): DependencyEdge[] {
  return tasks.flatMap((t) =>
    t.dependencies.map((from) => ({ from, to: t.id, reason: 'Order in the source tasks.md' })),
  );
}

export function convertTasksMarkdown(
  markdown: string,
  options: TasksImportOptions,
): Result<ImportedPlan> {
  if (!FEATURE_ID.test(options.id)) {
    return { ok: false, error: Errors.planInvalid(`'${options.id}' is not a FEATURE-NNN id`) };
  }
  if (options.verify.length === 0) {
    return { ok: false, error: Errors.planInvalid('a verification command is required') };
  }
  const { open, done } = parseItems(markdown);
  if (open.length === 0) {
    return { ok: false, error: Errors.planInvalid('no unchecked "- [ ]" task lines found') };
  }
  const tasks = buildTasks(open, options.verify);
  const plan: ImplementationPlan = {
    featureId: options.id,
    tasks,
    edges: buildEdges(tasks),
    verticalSlices: [],
  };
  const checked = validatePlan(plan);
  return checked.ok ? { ok: true, value: { plan, skippedDone: done } } : checked;
}
