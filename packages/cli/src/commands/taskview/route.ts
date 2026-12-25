// packages/cli/src/commands/taskview/route.ts
//
// `kit taskview route <goalId> <taskId> [--json]`: fetch a TaskView task,
// map it to a Kit WorkRequest, and print the computed WorkRoute. Read-only:
// TaskView is read through its API and nothing is written to either side.

import path from 'node:path';
import {
  TaskViewApiError,
  createTaskViewClient,
  taskViewTaskToWorkRequest,
  type TaskViewTask,
} from '@agentic-sdlc-kit/taskview-adapter';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { routeRequest } from '../../application/work/route-request.js';
import { escapeControls } from '../../output/index.js';
import type { CommandContext, CommandResult } from '../types.js';
import { positiveInt, refuse, writeJson } from './shared.js';

export const ROUTE_USAGE = [
  'Usage: kit taskview route <goalId> <taskId> [--json]',
  '',
  'Reads TASKVIEW_URL and TASKVIEW_TOKEN from the environment, maps the task',
  'to a Kit WorkRequest, and prints its WorkRoute. Read-only.',
].join('\n');

interface RouteArgs {
  readonly goalId: number;
  readonly taskId: number;
  readonly json: boolean;
}

function parseArgs(argv: readonly string[]): RouteArgs | string {
  const flags = argv.filter((arg) => arg.startsWith('-'));
  const words = argv.filter((arg) => !arg.startsWith('-'));
  if (words[0] !== 'route') return ROUTE_USAGE;
  const unknown = flags.find((flag) => flag !== '--json');
  if (unknown !== undefined) return `unknown option ${unknown}`;
  if (words.length !== 3) return 'route requires <goalId> and <taskId>';
  const goalId = positiveInt(words[1] ?? '');
  const taskId = positiveInt(words[2] ?? '');
  if (goalId === null || taskId === null) return 'goalId and taskId must be positive integers';
  return { goalId, taskId, json: flags.includes('--json') };
}

function credentials(env: NodeJS.ProcessEnv): { baseUrl: string; token: string } | string {
  const baseUrl = env.TASKVIEW_URL?.trim();
  const token = env.TASKVIEW_TOKEN?.trim();
  if (!baseUrl || !token) return 'TASKVIEW_URL and TASKVIEW_TOKEN must be set';
  return { baseUrl, token };
}

function errorMessage(error: unknown): string {
  if (error instanceof TaskViewApiError) return error.message;
  return escapeControls(error instanceof Error ? error.message : String(error));
}

function formatResult(task: TaskViewTask, requestId: string, route: WorkRoute): string {
  const description = escapeControls((task.description ?? '').trim() || '(no description)');
  const kinds = route.kinds.map((kind) => `${kind.kind} (${kind.confidence})`).join(', ');
  const lines = [
    `TaskView task: #${task.id} in project ${task.goalId} — ${description}`,
    `Work request: ${requestId}`,
    `Work kinds: ${kinds}`,
    `Verify by: ${route.verification}    Maturity: ${route.maturity}    Risk ceiling: ${route.posture.ceiling}`,
    `Governed run: ${route.governedRun ?? 'none'}`,
  ];
  if (route.limitations.length > 0) {
    lines.push('Limitations:', ...route.limitations.map((limit) => `  - ${escapeControls(limit)}`));
  }
  return `${lines.join('\n')}\n`;
}

async function runRoute(ctx: CommandContext, args: RouteArgs): Promise<CommandResult> {
  const creds = credentials(process.env);
  if (typeof creds === 'string') return refuse(ctx, creds, 2);
  const client = createTaskViewClient({ baseUrl: creds.baseUrl, token: creds.token });
  try {
    const task = await client.getTask(args.taskId);
    if (task.goalId !== args.goalId) {
      return refuse(
        ctx,
        `task #${task.id} belongs to project ${task.goalId}, not ${args.goalId}`,
        1,
      );
    }
    const workRequest = taskViewTaskToWorkRequest(task, { repositories: [path.basename(ctx.cwd)] });
    const route = await routeRequest(
      { text: workRequest.text, attachments: workRequest.attachments },
      ctx.cwd,
    );
    ctx.stdout(
      args.json
        ? writeJson({ workRequest, route })
        : formatResult(task, workRequest.id, route),
    );
    return { exitCode: 0 };
  } catch (error) {
    return refuse(ctx, errorMessage(error), 1);
  }
}

export async function runRouteCommand(
  ctx: CommandContext,
  argv: readonly string[],
): Promise<CommandResult> {
  const parsed = parseArgs(argv);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  return runRoute(ctx, parsed);
}
