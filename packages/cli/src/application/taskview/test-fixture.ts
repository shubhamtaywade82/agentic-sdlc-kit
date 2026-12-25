// packages/cli/src/application/taskview/test-fixture.ts
//
// Test support for the TaskView bridge: a real HTTP fake TaskView task API
// and helpers for seeding recorded Kit WorkOutcomes. Test-file only.

import { promises as fs } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { WorkOutcomeSchema, type WorkOutcome } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '@agentic-sdlc-kit/core';
import { TaskViewTaskSchema, type TaskViewTask } from '@agentic-sdlc-kit/taskview-adapter';

export function makeOutcome(
  requestId: string,
  overrides: Partial<WorkOutcome> = {},
): WorkOutcome {
  return WorkOutcomeSchema.parse({
    schemaVersion: 1,
    requestId,
    kind: 'explain',
    status: 'completed',
    maturity: 'exploratory',
    verification: 'evidence-citations',
    evidence: [
      {
        id: 'ev-1',
        type: 'citation',
        subject: 'Source reference',
        result: { checked: 1, invalid: [] },
        supportsCompletion: true,
        limitations: [],
        recordedAt: '2026-12-25T00:00:00.000Z',
      },
    ],
    limitations: [],
    recordedAt: '2026-12-25T00:00:00.000Z',
    ...overrides,
  });
}

export async function seedOutcome(
  projectRoot: string,
  outcome: WorkOutcome,
  env: NodeJS.ProcessEnv = {},
): Promise<void> {
  const dir = path.join(kitStateRoot(projectRoot, env), 'state', 'work-outcomes');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${outcome.requestId}.json`), JSON.stringify(outcome));
}

export interface FakeCall {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: string;
}

export interface PatchReply {
  readonly status?: number;
  readonly nullBody?: boolean;
  readonly syncFailed?: boolean;
}

export interface FakeTaskView {
  readonly url: string;
  readonly token: string;
  readonly tasks: Map<number, TaskViewTask>;
  readonly calls: readonly FakeCall[];
  failNextGets(status: number, times?: number): void;
  queuePatchReply(reply: PatchReply): void;
  setDelay(delay: { readonly getMs?: number; readonly patchMs?: number }): void;
  setTask(task: Partial<TaskViewTask> & { id: number; goalId: number }): TaskViewTask;
  close(): Promise<void>;
}

function taskOf(input: Partial<TaskViewTask> & { id: number; goalId: number }): TaskViewTask {
  return TaskViewTaskSchema.parse({
    description: '',
    note: '',
    complete: false,
    ...input,
  });
}

export async function createFakeTaskView(
  initialTasks: ReadonlyArray<Partial<TaskViewTask> & { id: number; goalId: number }> = [],
  token = 'tvk_test',
): Promise<FakeTaskView> {
  const tasks = new Map<number, TaskViewTask>();
  for (const task of initialTasks) tasks.set(task.id, taskOf(task));
  const calls: FakeCall[] = [];
  const getFailures: number[] = [];
  const patchReplies: PatchReply[] = [];
  const delay = { getMs: 0, patchMs: 0 };

  const envelope = (response: unknown): string => JSON.stringify({ response, rid: 1 });
  const send = (res: ServerResponse, status: number, body: string): void => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body);
  };
  const readBody = (req: IncomingMessage): Promise<string> =>
    new Promise((resolve) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });

  const handleGet = async (taskId: number, res: ServerResponse): Promise<void> => {
    if (delay.getMs > 0) await new Promise((resolve) => setTimeout(resolve, delay.getMs));
    const failed = getFailures.shift();
    if (failed !== undefined) {
      send(res, failed, JSON.stringify({ error: 'fixture-failure' }));
      return;
    }
    send(res, 200, envelope(tasks.get(taskId) ?? null));
  };

  const handlePatch = async (raw: string, res: ServerResponse): Promise<void> => {
    if (delay.patchMs > 0) await new Promise((resolve) => setTimeout(resolve, delay.patchMs));
    const reply = patchReplies.shift() ?? {};
    if (reply.status !== undefined) {
      send(res, reply.status, JSON.stringify({ error: 'fixture-failure' }));
      return;
    }
    if (reply.nullBody === true) {
      send(res, 200, envelope(null));
      return;
    }
    const patch = JSON.parse(raw) as { id?: number; complete?: boolean; note?: string };
    const current = patch.id === undefined ? undefined : tasks.get(patch.id);
    if (current === undefined) {
      send(res, 200, envelope(null));
      return;
    }
    const updated = taskOf({
      ...current,
      ...(patch.complete === undefined ? {} : { complete: patch.complete }),
      ...(patch.note === undefined ? {} : { note: patch.note }),
    });
    tasks.set(updated.id, updated);
    send(
      res,
      200,
      envelope(reply.syncFailed === true ? { ...updated, syncFailed: true } : updated),
    );
  };

  const server = createServer((req, res) => {
    void readBody(req).then((body) => {
      const url = req.url ?? '';
      calls.push({ method: req.method ?? '', path: url, authorization: req.headers.authorization, body });
      if (req.headers.authorization !== `Bearer ${token}`) {
        send(res, 401, JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      const match = /^\/module\/tasks\/(\d+)$/.exec(url);
      if (req.method === 'GET' && match !== null) {
        void handleGet(Number(match[1]), res);
        return;
      }
      if (req.method === 'PATCH' && url === '/module/tasks') {
        void handlePatch(body, res);
        return;
      }
      send(res, 404, JSON.stringify({ error: 'not-found' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    token,
    tasks,
    calls,
    failNextGets(status: number, times = 1): void {
      for (let i = 0; i < times; i += 1) getFailures.push(status);
    },
    queuePatchReply(reply: PatchReply): void {
      patchReplies.push(reply);
    },
    setDelay(next: { readonly getMs?: number; readonly patchMs?: number }): void {
      if (next.getMs !== undefined) delay.getMs = next.getMs;
      if (next.patchMs !== undefined) delay.patchMs = next.patchMs;
    },
    setTask(input): TaskViewTask {
      const task = taskOf(input);
      tasks.set(task.id, task);
      return task;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
