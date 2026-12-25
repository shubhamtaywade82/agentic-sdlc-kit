import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signTaskViewWebhook } from '@agentic-sdlc-kit/taskview-adapter';
import { processInbox, receiveTaskViewWebhook } from './inbox.js';
import { linkTaskToOutcome } from './links.js';
import { claimDueJob } from './outbox.js';
import { loadBridgeState } from './state.js';
import { createFakeTaskView, makeOutcome, seedOutcome, type FakeTaskView } from './test-fixture.js';
import { drainOutbox } from './worker.js';

const T0 = new Date('2026-12-25T12:00:00.000Z');
const SECRET = 'whsec_test';
const MARKER = '[kit-outcome:req-1:2026-12-25T00:00:00.000Z]';

let root: string;
let fake: FakeTaskView | null = null;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-taskview-bridge-'));
});

afterEach(async () => {
  if (fake !== null) await fake.close();
  fake = null;
  await fs.rm(root, { recursive: true, force: true });
});

function envFor(server: FakeTaskView): NodeJS.ProcessEnv {
  return { TASKVIEW_URL: server.url, TASKVIEW_TOKEN: server.token };
}

function outcomePath(requestId: string): string {
  return path.join(root, '.ai-kit', 'state', 'work-outcomes', `${requestId}.json`);
}

async function linkTask(
  server: FakeTaskView,
  requestId: string,
  time = T0,
): Promise<void> {
  const linked = await linkTaskToOutcome(
    root,
    { goalId: 7, taskId: 42, requestId },
    { env: envFor(server), now: time },
  );
  expect(linked.ok).toBe(true);
}

async function deliver(
  server: FakeTaskView,
  event: unknown,
  time: Date = T0,
): Promise<Awaited<ReturnType<typeof receiveTaskViewWebhook>>> {
  const rawBody = JSON.stringify(event);
  return receiveTaskViewWebhook({
    projectRoot: root,
    rawBody,
    signature: signTaskViewWebhook(rawBody, SECRET),
    secret: SECRET,
    env: envFor(server),
    now: time,
  });
}

describe('durable TaskView bridge', () => {
  it('deduplicates webhook replay and applies the projection note once (TV-AT-18)', async () => {
    fake = await createFakeTaskView([
      { id: 42, goalId: 7, description: 'Fix crash', note: 'user note' },
    ]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    const event = {
      event: 'task.updated',
      timestamp: T0.toISOString(),
      task: { id: 42, goalId: 7, description: 'Fix crash', note: 'user note', complete: false },
    };
    expect(await deliver(fake, event)).toMatchObject({ ok: true, status: 'accepted' });
    expect(await deliver(fake, event)).toMatchObject({ ok: true, status: 'duplicate' });
    expect(Object.keys((await loadBridgeState(root, envFor(fake))).inbox)).toHaveLength(1);

    const inbox = await processInbox(root, envFor(fake), T0);
    expect(inbox).toMatchObject({ processed: 1, jobsEnqueued: 0 });
    const drain = await drainOutbox(root, { env: envFor(fake), now: T0 });
    expect(drain).toMatchObject({ processed: 1, succeeded: 1 });

    expect(await deliver(fake, event)).toMatchObject({ ok: true, status: 'duplicate' });
    expect(await processInbox(root, envFor(fake), T0)).toMatchObject({ processed: 0 });
    expect(await drainOutbox(root, { env: envFor(fake), now: T0 })).toMatchObject({
      processed: 0,
    });
    const patches = fake.calls.filter((call) => call.method === 'PATCH');
    expect(patches).toHaveLength(1);
    const task = fake.tasks.get(42)!;
    expect(task.complete).toBe(true);
    expect(task.note).toContain('user note');
    expect(task.note!.split(MARKER)).toHaveLength(2);
    expect(JSON.parse(await fs.readFile(outcomePath('req-1'), 'utf8'))).toMatchObject({
      status: 'completed',
    });
  });

  it('converges to invalidation for delete/update in either delivery order (TV-AT-19)', async () => {
    fake = await createFakeTaskView([
      { id: 42, goalId: 7, description: 'One' },
      { id: 43, goalId: 7, description: 'Two' },
    ]);
    await seedOutcome(root, makeOutcome('req-42'));
    await seedOutcome(root, makeOutcome('req-43'));
    expect(
      (await linkTaskToOutcome(root, { goalId: 7, taskId: 42, requestId: 'req-42' }, { env: envFor(fake), now: T0 })).ok,
    ).toBe(true);
    expect(
      (await linkTaskToOutcome(root, { goalId: 7, taskId: 43, requestId: 'req-43' }, { env: envFor(fake), now: T0 })).ok,
    ).toBe(true);
    const staleUpdate42 = {
      event: 'task.updated',
      timestamp: T0.toISOString(),
      task: { id: 42, goalId: 7, description: 'One', complete: true },
    };
    const staleUpdate43 = { ...staleUpdate42, task: { ...staleUpdate42.task, id: 43 } };
    const delete42 = {
      event: 'task.deleted',
      timestamp: T0.toISOString(),
      taskId: 42,
      goalId: 7,
    };
    const delete43 = {
      event: 'task.deleted',
      timestamp: T0.toISOString(),
      taskId: 43,
      goalId: 0,
    };

    await deliver(fake, delete42, new Date(T0.getTime() + 1));
    await deliver(fake, staleUpdate42, new Date(T0.getTime() + 2));
    await deliver(fake, staleUpdate43, new Date(T0.getTime() + 3));
    await deliver(fake, delete43, new Date(T0.getTime() + 4));
    expect(await processInbox(root, envFor(fake), new Date(T0.getTime() + 5))).toMatchObject({
      processed: 4,
      invalidated: 2,
    });
    expect(await drainOutbox(root, { env: envFor(fake), now: T0 })).toMatchObject({
      processed: 0,
    });

    const state = await loadBridgeState(root, envFor(fake));
    for (const link of Object.values(state.links)) {
      expect(link.status).toBe('invalidated');
      expect(link.invalidationReason).toBe('task-deleted');
    }
    for (const job of Object.values(state.outbox)) expect(job.status).toBe('cancelled');
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
    await expect(fs.access(outcomePath('req-42'))).resolves.toBeUndefined();
    await expect(fs.access(outcomePath('req-43'))).resolves.toBeUndefined();
  });

  it('retries a projection through a TaskView outage without changing Kit work (TV-AT-20)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    const outcome = makeOutcome('req-1');
    await seedOutcome(root, outcome);
    await linkTask(fake, 'req-1');
    fake.failNextGets(503);
    const first = await drainOutbox(root, { env: envFor(fake), now: T0 });
    expect(first).toMatchObject({ processed: 1, retried: 1, succeeded: 0, skipped: 0 });

    let state = await loadBridgeState(root, envFor(fake));
    const link = state.links['taskview:goal:7:task:42'];
    expect(link?.status).toBe('active');
    expect(link?.projection).toBeUndefined();
    const job = Object.values(state.outbox)[0]!;
    expect(job).toMatchObject({ status: 'pending', attempts: 1 });
    expect(job.lastError).toContain('TaskView API returned 503');
    expect(JSON.parse(await fs.readFile(outcomePath('req-1'), 'utf8'))).toEqual(outcome);

    expect(
      await drainOutbox(root, { env: envFor(fake), now: new Date(T0.getTime() + 500) }),
    ).toMatchObject({ processed: 0 });
    const later = new Date(T0.getTime() + 1_000);
    expect(await drainOutbox(root, { env: envFor(fake), now: later })).toMatchObject({
      processed: 1,
      succeeded: 1,
    });
    state = await loadBridgeState(root, envFor(fake));
    expect(state.links['taskview:goal:7:task:42']?.projection).toMatchObject({
      marker: MARKER,
      complete: true,
      patched: true,
    });
    expect(fake.tasks.get(42)?.complete).toBe(true);
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
    const rawState = await fs.readFile(
      path.join(root, '.ai-kit', 'state', 'taskview-bridge', 'state.json'),
      'utf8',
    );
    expect(rawState).not.toContain(fake.token);
  });

  it('treats syncFailed and null PATCH replies as non-success and forces retry (TV-23)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    fake.queuePatchReply({ syncFailed: true });
    const first = await drainOutbox(root, { env: envFor(fake), now: T0 });
    expect(first).toMatchObject({ processed: 1, retried: 1 });
    let state = await loadBridgeState(root, envFor(fake));
    let job = Object.values(state.outbox)[0]!;
    expect(job).toMatchObject({ status: 'pending', forcePatch: true, attempts: 1 });
    expect(job.lastError).toBe('TaskView reported syncFailed');
    expect(state.links['taskview:goal:7:task:42']?.projection).toBeUndefined();

    fake.queuePatchReply({ nullBody: true });
    const second = new Date(T0.getTime() + 1_000);
    expect(await drainOutbox(root, { env: envFor(fake), now: second })).toMatchObject({
      processed: 1,
      retried: 1,
    });
    state = await loadBridgeState(root, envFor(fake));
    job = Object.values(state.outbox)[0]!;
    expect(job.lastError).toBe('TaskView PATCH returned no task');
    expect(state.links['taskview:goal:7:task:42']?.projection).toBeUndefined();

    const third = new Date(second.getTime() + 2_000);
    expect(await drainOutbox(root, { env: envFor(fake), now: third })).toMatchObject({
      processed: 1,
      succeeded: 1,
      skipped: 0,
    });
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(3);
    const task = fake.tasks.get(42)!;
    expect(task.complete).toBe(true);
    expect(task.note!.split(MARKER)).toHaveLength(2);
  });

  it('resumes a pending inbox and an expired projection lease after a crash (TV-AT-25)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    await deliver(fake, {
      event: 'task.updated',
      timestamp: T0.toISOString(),
      task: { id: 42, goalId: 7, description: 'Fix', complete: false },
    });
    const before = await loadBridgeState(root, envFor(fake));
    expect(Object.values(before.inbox)[0]?.status).toBe('pending');
    expect(await processInbox(root, envFor(fake), T0)).toMatchObject({ processed: 1 });

    const claimed = await claimDueJob(root, envFor(fake), { now: T0, leaseMs: 1_000 });
    expect(claimed?.job.status).toBe('in-flight');
    const later = new Date(T0.getTime() + 1_000);
    const resumed = await drainOutbox(root, { env: envFor(fake), now: later });
    expect(resumed).toMatchObject({ processed: 1, succeeded: 1 });
    const state = await loadBridgeState(root, envFor(fake));
    expect(Object.values(state.inbox)[0]?.status).toBe('processed');
    expect(Object.values(state.outbox)[0]).toMatchObject({ status: 'succeeded', attempts: 2 });
    expect(state.links['taskview:goal:7:task:42']?.projection).toMatchObject({
      patched: true,
      marker: MARKER,
    });
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });
});
