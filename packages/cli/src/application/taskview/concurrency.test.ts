import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { invalidateLink, linkTaskToOutcome } from './links.js';
import { claimDueJob } from './outbox.js';
import { reconcileBridge } from './reconcile.js';
import { loadBridgeState } from './state.js';
import { createFakeTaskView, makeOutcome, seedOutcome, type FakeTaskView } from './test-fixture.js';
import { drainOutbox } from './worker.js';

const T0 = new Date('2026-12-25T12:00:00.000Z');
const MARKER = '[kit-outcome:req-1:2026-12-25T00:00:00.000Z]';

let root: string;
let fake: FakeTaskView | null = null;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-taskview-concurrency-'));
});

afterEach(async () => {
  if (fake !== null) await fake.close();
  fake = null;
  await fs.rm(root, { recursive: true, force: true });
});

function envFor(server: FakeTaskView): NodeJS.ProcessEnv {
  return { TASKVIEW_URL: server.url, TASKVIEW_TOKEN: server.token };
}

async function linkTask(server: FakeTaskView, requestId: string): Promise<void> {
  const linked = await linkTaskToOutcome(
    root,
    { goalId: 7, taskId: 42, requestId },
    { env: envFor(server), now: T0 },
  );
  expect(linked.ok).toBe(true);
}

async function waitFor(condition: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('TaskView bridge concurrency and recovery', () => {
  it('cancels an expired in-flight lease when its link was invalidated (TV-AT-25)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    const claimed = await claimDueJob(root, envFor(fake), { now: T0, leaseMs: 1_000 });
    expect(claimed?.job.status).toBe('in-flight');
    await invalidateLink(root, claimed!.job.workItemId, 'task-deleted', {
      env: envFor(fake),
      now: new Date(T0.getTime() + 100),
    });

    const drained = await drainOutbox(root, {
      env: envFor(fake),
      now: new Date(T0.getTime() + 2_000),
    });
    expect(drained).toMatchObject({ processed: 0 });
    const state = await loadBridgeState(root, envFor(fake));
    expect(state.outbox[claimed!.job.id]).toMatchObject({
      status: 'cancelled',
      attempts: 1,
      lastError: 'link is no longer active',
    });
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
  });

  it('serialises concurrent projection drains into one PATCH and one marker (TV-AT-24)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    fake.setDelay({ patchMs: 80 });

    const [first, second] = await Promise.all([
      drainOutbox(root, { env: envFor(fake), now: T0 }),
      drainOutbox(root, { env: envFor(fake), now: T0 }),
    ]);
    expect(first.processed + second.processed).toBe(1);
    expect(first.succeeded + second.succeeded).toBe(1);
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
    const task = fake.tasks.get(42)!;
    expect(task.complete).toBe(true);
    expect(task.note!.split(MARKER)).toHaveLength(2);
    const state = await loadBridgeState(root, envFor(fake));
    expect(Object.values(state.outbox)).toHaveLength(1);
    expect(Object.values(state.outbox)[0]).toMatchObject({ status: 'succeeded', attempts: 1 });
  });

  it('keeps the latest link revision authoritative when retargeted mid-projection (TV-AT-24)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-old', { status: 'completed' }));
    await seedOutcome(root, makeOutcome('req-new', { status: 'failed' }));
    await linkTask(fake, 'req-old');
    fake.setDelay({ patchMs: 120 });

    const first = drainOutbox(root, { env: envFor(fake), now: T0 });
    await waitFor(() => fake!.calls.some((call) => call.method === 'PATCH'));
    const retargeted = await linkTaskToOutcome(
      root,
      { goalId: 7, taskId: 42, requestId: 'req-new' },
      { env: envFor(fake), now: new Date(T0.getTime() + 1) },
    );
    expect(retargeted).toMatchObject({ ok: true, status: 'updated' });
    const second = drainOutbox(root, {
      env: envFor(fake),
      now: new Date(T0.getTime() + 2),
    });
    const [firstSummary, secondSummary] = await Promise.all([first, second]);
    expect(firstSummary.superseded).toBe(1);
    expect(secondSummary.succeeded).toBe(1);
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(2);

    const task = fake.tasks.get(42)!;
    expect(task.complete).toBe(false);
    expect(task.note).toContain('[kit-outcome:req-new:2026-12-25T00:00:00.000Z]');
    const state = await loadBridgeState(root, envFor(fake));
    const link = state.links['taskview:goal:7:task:42']!;
    expect(link.revision).toBe(2);
    expect(link.projection).toMatchObject({
      linkRevision: 2,
      complete: false,
      patched: true,
    });
    expect(
      Object.values(state.outbox)
        .map((job) => `${job.linkRevision}:${job.status}`)
        .sort(),
    ).toEqual(['1:superseded', '2:succeeded']);
  });

  it('serialises concurrent reconcilers into one drift repair PATCH (TV-AT-24)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 'req-1');
    expect(await drainOutbox(root, { env: envFor(fake), now: T0 })).toMatchObject({
      succeeded: 1,
    });
    const projected = fake.tasks.get(42)!;
    fake.setTask({ ...projected, complete: false });
    fake.setDelay({ getMs: 20, patchMs: 60 });

    const [first, second] = await Promise.all([
      reconcileBridge(root, { env: envFor(fake), now: new Date(T0.getTime() + 1_000) }),
      reconcileBridge(root, { env: envFor(fake), now: new Date(T0.getTime() + 1_001) }),
    ]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(first.driftFound + second.driftFound).toBe(2);
    expect(first.jobsEnqueued + second.jobsEnqueued).toBe(1);
    expect(first.drain.succeeded + second.drain.succeeded).toBe(1);
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(2);
    const restored = fake.tasks.get(42)!;
    expect(restored.complete).toBe(true);
    expect(restored.note!.split(MARKER)).toHaveLength(2);
    const state = await loadBridgeState(root, envFor(fake));
    expect(Object.values(state.outbox)).toHaveLength(2);
    expect(Object.values(state.outbox).every((job) => job.status === 'succeeded')).toBe(true);
  });
});
