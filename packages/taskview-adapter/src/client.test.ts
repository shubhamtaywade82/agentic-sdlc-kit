import { describe, expect, it, vi } from 'vitest';
import { createTaskViewClient, TaskViewApiError } from './client.js';

const task = {
  id: 42,
  goalId: 7,
  description: 'Fix crash when saving an empty form',
  note: 'Stack trace',
  complete: false,
  tags: [1],
  assignedUsers: [10],
  subtasks: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeFetch(handler: (url: string, init: RequestInit) => Response) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('createTaskViewClient', () => {
  it('gets a task with bearer auth and unwraps the response envelope', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: task, rid: 'r1' }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local/',
      token: 'tvk_secret',
      fetchImpl,
    });

    const result = await client.getTask(42);

    expect(result.id).toBe(42);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://taskview.local/module/tasks/42');
    expect((init.headers as Headers).get('authorization')).toBe('Bearer tvk_secret');
    expect(init.method).toBeUndefined();
  });

  it('lists tasks with default pagination and filter query parameters', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: [task] }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });

    const tasks = await client.listTasks({ goalId: 7 });

    expect(tasks).toHaveLength(1);
    const [url] = fetchImpl.mock.calls[0] as [string];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/module/tasks');
    expect(parsed.searchParams.get('goalId')).toBe('7');
    expect(parsed.searchParams.get('componentId')).toBe('-1401');
    expect(parsed.searchParams.get('page')).toBe('0');
    expect(parsed.searchParams.get('showCompleted')).toBe('0');
    expect(parsed.searchParams.get('firstNew')).toBe('0');
  });

  it('sends an update patch and preserves the syncFailed flag from the response', async () => {
    const fetchImpl = fakeFetch(() =>
      jsonResponse({ response: { ...task, complete: true, note: 'done', syncFailed: true } }),
    );
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });

    const updated = await client.updateTask({ id: 42, complete: true, note: 'done' });

    expect(updated?.complete).toBe(true);
    expect(updated?.syncFailed).toBe(true);
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ id: 42, complete: true, note: 'done' });
    expect((init.headers as Headers).get('content-type')).toBe('application/json');
  });

  it('returns null when the update response is null', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: null }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });
    await expect(client.updateTask({ id: 42, complete: true })).resolves.toBeNull();
  });

  it('reports a 404 for a missing task', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: null }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });
    await expect(client.getTask(99)).rejects.toMatchObject({
      name: 'TaskViewApiError',
      status: 404,
    });
  });

  it('turns non-2xx responses into an error without leaking the token or body', async () => {
    const fetchImpl = fakeFetch(() =>
      jsonResponse({ response: { error: 'token tvk_secret rejected' } }, 401),
    );
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });

    const failure = client.getTask(42);
    await expect(failure).rejects.toBeInstanceOf(TaskViewApiError);
    await expect(failure).rejects.toThrow('TaskView API returned 401');
    await expect(failure).rejects.not.toThrow('tvk_secret');
  });

  it('rejects a malformed task payload', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: { id: 'not-a-number' } }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });
    await expect(client.getTask(42)).rejects.toThrow();
  });

  it('rejects a response without the TaskView envelope instead of treating it as missing', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ task }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });
    await expect(client.getTask(42)).rejects.toMatchObject({
      name: 'TaskViewApiError',
      status: 502,
      message: 'TaskView API returned a malformed response',
    });
  });

  it('rejects a null list response instead of reporting an empty board', async () => {
    const fetchImpl = fakeFetch(() => jsonResponse({ response: null }));
    const client = createTaskViewClient({
      baseUrl: 'http://taskview.local',
      token: 'tvk_secret',
      fetchImpl,
    });
    await expect(client.listTasks({ goalId: 7 })).rejects.toThrow();
  });
});
