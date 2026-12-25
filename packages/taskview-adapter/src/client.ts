// packages/taskview-adapter/src/client.ts
//
// Minimal TaskView HTTP client over the public task API. Uses the configured
// base URL, sends the API token only in the Authorization header, and never
// echoes a response body or token in errors.

import { z } from 'zod';
import {
  TaskViewTaskSchema,
  TaskViewTaskPatchSchema,
  TaskViewUpdatedTaskSchema,
  type TaskViewTask,
  type TaskViewTaskPatch,
  type TaskViewUpdatedTask,
} from './schemas.js';

const DEFAULT_TIMEOUT_MS = 15_000;
const ALL_TASKS_LIST_ID = -1401;

export class TaskViewApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'TaskViewApiError';
    this.status = status;
  }
}

export interface TaskViewClientOptions {
  readonly baseUrl: string;
  readonly token: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

export interface ListTasksInput {
  readonly goalId: number;
  readonly page?: number;
  readonly componentId?: number;
  readonly showCompleted?: boolean;
  readonly firstNew?: boolean;
}

function listQuery(input: ListTasksInput): string {
  return new URLSearchParams({
    goalId: String(input.goalId),
    componentId: String(input.componentId ?? ALL_TASKS_LIST_ID),
    page: String(input.page ?? 0),
    showCompleted: input.showCompleted ? '1' : '0',
    firstNew: input.firstNew ? '1' : '0',
  }).toString();
}

function envelope(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('response' in value)) {
    throw new TaskViewApiError(502, 'TaskView API returned a malformed response');
  }
  return (value as { response: unknown }).response;
}

export function createTaskViewClient(options: TaskViewClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request(path: string, init: RequestInit = {}): Promise<unknown> {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${options.token}`);
    headers.set('accept', 'application/json');
    if (init.body !== undefined) headers.set('content-type', 'application/json');
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new TaskViewApiError(response.status, `TaskView API returned ${response.status}`);
    }
    return envelope(await response.json());
  }

  return {
    async getTask(taskId: number): Promise<TaskViewTask> {
      const raw = await request(`/module/tasks/${taskId}`);
      if (raw === null || raw === undefined) {
        throw new TaskViewApiError(404, 'TaskView task not found');
      }
      return TaskViewTaskSchema.parse(raw);
    },

    async listTasks(input: ListTasksInput): Promise<TaskViewTask[]> {
      const raw = await request(`/module/tasks?${listQuery(input)}`);
      return z.array(TaskViewTaskSchema).parse(raw);
    },

    async updateTask(patch: TaskViewTaskPatch): Promise<TaskViewUpdatedTask | null> {
      const body = JSON.stringify(TaskViewTaskPatchSchema.parse(patch));
      const raw = await request('/module/tasks', { method: 'PATCH', body });
      return raw === null ? null : TaskViewUpdatedTaskSchema.parse(raw);
    },
  };
}

export type TaskViewClient = ReturnType<typeof createTaskViewClient>;
