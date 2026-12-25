import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeTaskView,
  makeOutcome,
  seedOutcome,
} from '../application/taskview/test-fixture.js';
import { taskviewCommand } from './taskview.js';
import type { CommandContext } from './types.js';

const dirs: string[] = [];
const originalEnv = { ...process.env };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  for (const key of ['TASKVIEW_URL', 'TASKVIEW_TOKEN', 'TASKVIEW_WEBHOOK_SECRET']) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function makeCtx(argv: string[], existingDir?: string): CommandContext & { output: string } {
  const dir = existingDir ?? mkdtempSync(path.join(tmpdir(), 'kit-taskview-'));
  if (existingDir === undefined) dirs.push(dir);
  const lines: string[] = [];
  return {
    argv,
    cwd: dir,
    stdout: (s: string) => void lines.push(s),
    stderr: (s: string) => void lines.push(`ERR: ${s}`),
    get output() {
      return lines.join('\n');
    },
  } as CommandContext & { output: string };
}

function stubTaskFetch(task: unknown, status = 200) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ response: task }), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('taskview command', () => {
  it('routes a TaskView task and prints JSON when requested', async () => {
    vi.stubEnv('TASKVIEW_URL', 'http://taskview.local');
    vi.stubEnv('TASKVIEW_TOKEN', 'tvk_secret');
    const fetchMock = stubTaskFetch({
      id: 42,
      goalId: 7,
      description: 'Fix crash when saving an empty form',
      note: 'TypeError at save.ts:18',
      complete: false,
      subtasks: [],
    });
    const c = makeCtx(['route', '7', '42', '--json']);

    const result = await taskviewCommand.run(c);

    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(c.output);
    expect(parsed.workRequest.id).toBe('taskview:goal:7:task:42');
    expect(parsed.workRequest.attachments).toEqual(['TypeError at save.ts:18']);
    expect(parsed.route.kinds[0].kind).toBe('fix');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://taskview.local/module/tasks/42');
    expect((init.headers as Headers).get('authorization')).toBe('Bearer tvk_secret');
  });

  it('prints a human-readable route by default', async () => {
    vi.stubEnv('TASKVIEW_URL', 'http://taskview.local');
    vi.stubEnv('TASKVIEW_TOKEN', 'tvk_secret');
    stubTaskFetch({
      id: 42,
      goalId: 7,
      description: 'Add a dark mode toggle',
      complete: false,
      subtasks: [],
    });
    const c = makeCtx(['route', '7', '42']);

    const result = await taskviewCommand.run(c);

    expect(result.exitCode).toBe(0);
    expect(c.output).toContain('TaskView task: #42 in project 7');
    expect(c.output).toContain('Work request: taskview:goal:7:task:42');
    expect(c.output).toContain('Work kinds:');
    expect(c.output).toContain('Verify by:');
  });

  it('refuses when credentials are missing', async () => {
    delete process.env.TASKVIEW_URL;
    delete process.env.TASKVIEW_TOKEN;
    const c = makeCtx(['route', '7', '42']);
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(2);
    expect(c.output).toContain('TASKVIEW_URL and TASKVIEW_TOKEN must be set');
  });

  it('refuses invalid arguments before touching the network', async () => {
    const fetchMock = stubTaskFetch({});
    const c = makeCtx(['route', '0', 'abc']);
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(2);
    expect(c.output).toContain('positive integers');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prints help', async () => {
    const c = makeCtx(['--help']);
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(0);
    expect(c.output).toContain('kit taskview route');
    expect(c.output).toContain('kit taskview link');
    expect(c.output).toContain('kit taskview drain');
    expect(c.output).toContain('kit taskview reconcile');
    expect(c.output).toContain('kit taskview status');
    expect(c.output).toContain('kit taskview serve');
  });

  it('links a task to a recorded WorkOutcome and queues its projection', async () => {
    const c = makeCtx(['link', '7', '42', 'req-1', '--json']);
    await seedOutcome(c.cwd, makeOutcome('req-1'));
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(c.output)).toMatchObject({
      ok: true,
      status: 'linked',
      link: {
        workItemId: 'taskview:goal:7:task:42',
        goalId: 7,
        taskId: 42,
        result: { kind: 'work-outcome', requestId: 'req-1' },
        revision: 1,
        status: 'active',
      },
      job: { kind: 'project', status: 'pending', linkRevision: 1 },
    });
  });

  it('drains, reconciles drift, and reports bridge status through the CLI', async () => {
    const fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    try {
      vi.stubEnv('TASKVIEW_URL', fake.url);
      vi.stubEnv('TASKVIEW_TOKEN', fake.token);
      const dir = mkdtempSync(path.join(tmpdir(), 'kit-taskview-flow-'));
      dirs.push(dir);
      await seedOutcome(dir, makeOutcome('req-1'));

      const link = makeCtx(['link', '7', '42', 'req-1'], dir);
      expect((await taskviewCommand.run(link)).exitCode).toBe(0);
      expect(link.output).toContain(
        'Linked TaskView task #42 in project 7 to req-1 (linked, revision 1).',
      );
      expect(link.output).toContain('Projection job:');

      const drain = makeCtx(['drain', '--json'], dir);
      expect((await taskviewCommand.run(drain)).exitCode).toBe(0);
      expect(JSON.parse(drain.output)).toMatchObject({ ok: true, processed: 1, succeeded: 1 });
      expect(fake.tasks.get(42)).toMatchObject({ complete: true });

      const status = makeCtx(['status', '--json'], dir);
      expect((await taskviewCommand.run(status)).exitCode).toBe(0);
      expect(JSON.parse(status.output)).toMatchObject({
        links: { total: 1, active: 1, invalidated: 0, staleProjection: 0 },
        inbox: { total: 0, pending: 0, processed: 0 },
        outbox: { total: 1, succeeded: 1, 'dead-letter': 0 },
        deadLetters: [],
      });

      const projected = fake.tasks.get(42)!;
      fake.setTask({ ...projected, complete: false });
      const reconcile = makeCtx(['reconcile', '--json'], dir);
      expect((await taskviewCommand.run(reconcile)).exitCode).toBe(0);
      expect(JSON.parse(reconcile.output)).toMatchObject({
        ok: true,
        driftFound: 1,
        jobsEnqueued: 1,
        drain: { processed: 1, succeeded: 1 },
      });
      expect(fake.tasks.get(42)?.complete).toBe(true);
    } finally {
      await fake.close();
    }
  });

  it('refuses invalid bridge usage and missing outcomes without writing state', async () => {
    const missingCreds = makeCtx(['drain']);
    delete process.env.TASKVIEW_URL;
    delete process.env.TASKVIEW_TOKEN;
    const drain = await taskviewCommand.run(missingCreds);
    expect(drain.exitCode).toBe(2);
    expect(missingCreds.output).toContain('TASKVIEW_URL and TASKVIEW_TOKEN must be set');

    const badIds = makeCtx(['link', '0', 'abc', 'req-1']);
    expect((await taskviewCommand.run(badIds)).exitCode).toBe(2);
    expect(badIds.output).toContain('positive integers');

    const missingOutcome = makeCtx(['link', '7', '42', 'missing']);
    const link = await taskviewCommand.run(missingOutcome);
    expect(link.exitCode).toBe(1);
    expect(missingOutcome.output).toContain('was not found or is unreadable');

    const badFlag = makeCtx(['reconcile', '--bad']);
    expect((await taskviewCommand.run(badFlag)).exitCode).toBe(2);
    expect(badFlag.output).toContain('unknown option --bad');

    const unknown = makeCtx(['bogus']);
    const refused = await taskviewCommand.run(unknown);
    expect(refused.exitCode).toBe(2);
    expect(unknown.output).toContain("unknown taskview subcommand 'bogus'");
  });

  it('refuses serve without a secret or valid port before listening', async () => {
    vi.stubEnv('TASKVIEW_WEBHOOK_SECRET', '');
    const noSecret = makeCtx(['serve', '--port', '4321']);
    const missingSecret = await taskviewCommand.run(noSecret);
    expect(missingSecret.exitCode).toBe(2);
    expect(noSecret.output).toContain('TASKVIEW_WEBHOOK_SECRET must be set');

    vi.stubEnv('TASKVIEW_WEBHOOK_SECRET', 'whsec_test');
    const badPort = makeCtx(['serve', '--port', '0']);
    const invalidPort = await taskviewCommand.run(badPort);
    expect(invalidPort.exitCode).toBe(2);
    expect(badPort.output).toContain('--port requires a port from 1 to 65535');

    const missingPort = makeCtx(['serve']);
    const noPort = await taskviewCommand.run(missingPort);
    expect(noPort.exitCode).toBe(2);
    expect(missingPort.output).toContain('serve requires --port <port>');

    const unknownOption = makeCtx(['serve', '--port', '4321', '--bogus']);
    const unknown = await taskviewCommand.run(unknownOption);
    expect(unknown.exitCode).toBe(2);
    expect(unknownOption.output).toContain('unknown option --bogus');
  });

  it('refuses a task that belongs to another project', async () => {
    vi.stubEnv('TASKVIEW_URL', 'http://taskview.local');
    vi.stubEnv('TASKVIEW_TOKEN', 'tvk_secret');
    stubTaskFetch({ id: 42, goalId: 8, description: 'Other project task', subtasks: [] });
    const c = makeCtx(['route', '7', '42']);
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.output).toContain('belongs to project 8, not 7');
  });

  it('reports API errors without leaking the token', async () => {
    vi.stubEnv('TASKVIEW_URL', 'http://taskview.local');
    vi.stubEnv('TASKVIEW_TOKEN', 'tvk_secret');
    stubTaskFetch({ error: 'token tvk_secret rejected' }, 401);
    const c = makeCtx(['route', '7', '42']);
    const result = await taskviewCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.output).toContain('TaskView API returned 401');
    expect(c.output).not.toContain('tvk_secret');
  });
});
