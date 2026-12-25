import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signTaskViewWebhook } from '@agentic-sdlc-kit/taskview-adapter';
import { receiveTaskViewWebhook } from './inbox.js';
import { linkTaskToOutcome } from './links.js';
import { reconcileBridge } from './reconcile.js';
import { BridgeStateError, bridgeStatePath, loadBridgeState } from './state.js';
import { bridgeStatus } from './status.js';
import { createFakeTaskView, makeOutcome, seedOutcome, type FakeTaskView } from './test-fixture.js';
import { drainOutbox } from './worker.js';

const T0 = new Date('2026-12-25T12:00:00.000Z');
const SECRET = 'whsec_test';

let root: string;
let fake: FakeTaskView | null = null;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-taskview-reconcile-'));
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
  goalId: number,
  taskId: number,
  requestId: string,
): Promise<void> {
  const linked = await linkTaskToOutcome(
    root,
    { goalId, taskId, requestId },
    { env: envFor(server), now: T0 },
  );
  expect(linked.ok).toBe(true);
}

describe('TaskView reconciler and authority boundaries', () => {
  it('invalidates deleted and project-mismatched links while keeping Kit results (TV-AT-22)', async () => {
    fake = await createFakeTaskView([
      { id: 42, goalId: 7, description: 'Deleted soon' },
      { id: 43, goalId: 8, description: 'Moved project' },
    ]);
    await seedOutcome(root, makeOutcome('req-1'));
    await seedOutcome(root, makeOutcome('req-2'));
    await linkTask(fake, 7, 42, 'req-1');
    await linkTask(fake, 7, 43, 'req-2');
    fake.tasks.delete(42);

    const report = await reconcileBridge(root, { env: envFor(fake), now: T0 });
    expect(report.ok).toBe(true);
    expect(report.linksChecked).toBe(2);
    expect(new Set(report.invalidated)).toEqual(
      new Set(['taskview:goal:7:task:42', 'taskview:goal:7:task:43']),
    );
    expect(report.drain).toMatchObject({ processed: 0 });
    const state = await loadBridgeState(root, envFor(fake));
    expect(state.links['taskview:goal:7:task:42']).toMatchObject({
      status: 'invalidated',
      invalidationReason: 'task-not-found',
    });
    expect(state.links['taskview:goal:7:task:43']).toMatchObject({
      status: 'invalidated',
      invalidationReason: 'project-mismatch',
    });
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
    await expect(fs.access(outcomePath('req-1'))).resolves.toBeUndefined();
    await expect(fs.access(outcomePath('req-2'))).resolves.toBeUndefined();
  });

  it('detects and repairs drift from Kit state, then stops after deletion (TV-AT-19)', async () => {
    fake = await createFakeTaskView([
      { id: 42, goalId: 7, description: 'Fix crash', note: 'User context' },
    ]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 7, 42, 'req-1');
    expect(await drainOutbox(root, { env: envFor(fake), now: T0 })).toMatchObject({
      succeeded: 1,
    });
    const projected = fake.tasks.get(42)!;
    expect(projected.complete).toBe(true);
    fake.setTask({ ...projected, complete: false, note: `${projected.note}\nUser edit` });

    const repaired = await reconcileBridge(root, {
      env: envFor(fake),
      now: new Date(T0.getTime() + 1_000),
    });
    expect(repaired).toMatchObject({ ok: true, driftFound: 1, jobsEnqueued: 1 });
    expect(repaired.drain).toMatchObject({ processed: 1, succeeded: 1 });
    const restored = fake.tasks.get(42)!;
    expect(restored.complete).toBe(true);
    expect(restored.note).toContain('User edit');
    const patchesAfterRepair = fake.calls.filter((call) => call.method === 'PATCH').length;
    expect(patchesAfterRepair).toBe(2);

    fake.tasks.delete(42);
    const afterDelete = await reconcileBridge(root, {
      env: envFor(fake),
      now: new Date(T0.getTime() + 2_000),
    });
    expect(afterDelete.invalidated).toEqual(['taskview:goal:7:task:42']);
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(2);
    await expect(fs.access(outcomePath('req-1'))).resolves.toBeUndefined();
  });

  it('never turns a TaskView checkbox into Kit completion and ignores unlinked tasks (TV-AT-21)', async () => {
    fake = await createFakeTaskView([
      { id: 42, goalId: 7, description: 'Work', note: 'Plan note', complete: true },
      { id: 44, goalId: 7, description: 'Unlinked', complete: true },
    ]);
    await seedOutcome(root, makeOutcome('req-1', { status: 'failed' }));
    await linkTask(fake, 7, 42, 'req-1');
    const rawTask = { id: 42, goalId: 7, description: 'Work', note: 'Plan note', complete: true };
    for (const task of [rawTask, { ...rawTask, id: 44, description: 'Unlinked', note: '' }]) {
      const body = JSON.stringify({ event: 'task.updated', timestamp: T0.toISOString(), task });
      const received = await receiveTaskViewWebhook({
        projectRoot: root,
        rawBody: body,
        signature: signTaskViewWebhook(body, SECRET),
        secret: SECRET,
        env: envFor(fake),
        now: T0,
      });
      expect(received).toMatchObject({ ok: true, status: 'accepted' });
    }

    const report = await reconcileBridge(root, { env: envFor(fake), now: T0 });
    expect(report).toMatchObject({ ok: true, driftFound: 1 });
    expect(report.inbox).toMatchObject({ processed: 2, jobsEnqueued: 0 });
    expect(report.drain).toMatchObject({ processed: 1, succeeded: 1 });
    const projected = fake.tasks.get(42)!;
    expect(projected.complete).toBe(false);
    expect(projected.note).toContain('Plan note');
    expect(projected.note).toContain('[kit-outcome:req-1:2026-12-25T00:00:00.000Z]');
    expect(JSON.parse(await fs.readFile(outcomePath('req-1'), 'utf8'))).toMatchObject({
      status: 'failed',
    });
    expect((await loadBridgeState(root, envFor(fake))).links).toHaveProperty(
      'taskview:goal:7:task:42',
    );
    expect((await loadBridgeState(root, envFor(fake))).links).not.toHaveProperty(
      'taskview:goal:7:task:44',
    );
    expect(fake.tasks.get(44)).toMatchObject({ complete: true, note: '' });
    await expect(fs.access(path.join(root, '.ai-kit', 'state', 'verdicts'))).rejects.toThrow();
  });

  it('refuses to link governed work or unsafe request ids (Phase 4 boundary)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7 }]);
    await seedOutcome(root, makeOutcome('req-gov', { kind: 'feature' }));
    const governed = await linkTaskToOutcome(
      root,
      { goalId: 7, taskId: 42, requestId: 'req-gov' },
      { env: envFor(fake), now: T0 },
    );
    expect(governed).toMatchObject({ ok: false });
    expect(governed.ok === false && governed.message).toContain(
      'Governed work requires a verified Kit completion verdict',
    );
    const unsafe = await linkTaskToOutcome(
      root,
      { goalId: 7, taskId: 42, requestId: '../escape' },
      { env: envFor(fake), now: T0 },
    );
    expect(unsafe).toMatchObject({ ok: false });
    expect((await loadBridgeState(root, envFor(fake))).links).toEqual({});
  });

  it('dead-letters exhausted projections with visible operator status (TV-AT-23)', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7, description: 'Fix' }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 7, 42, 'req-1');
    for (let i = 0; i < 5; i += 1) fake.queuePatchReply({ status: 503 });

    let now = T0;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const summary = await drainOutbox(root, { env: envFor(fake), now });
      if (attempt < 5) {
        expect(summary).toMatchObject({ processed: 1, retried: 1 });
        const state = await loadBridgeState(root, envFor(fake));
        const job = Object.values(state.outbox)[0]!;
        expect(job).toMatchObject({ status: 'pending', attempts: attempt });
        now = new Date(job.nextAttemptAt);
      } else {
        expect(summary).toMatchObject({ processed: 1, deadLettered: 1 });
      }
    }
    const status = await bridgeStatus(root, envFor(fake));
    expect(status.outbox['dead-letter']).toBe(1);
    expect(status.links).toMatchObject({ active: 1, staleProjection: 1 });
    expect(status.deadLetters).toHaveLength(1);
    expect(status.deadLetters[0]).toMatchObject({
      workItemId: 'taskview:goal:7:task:42',
      attempts: 5,
      maxAttempts: 5,
      lastError: 'TaskView API returned 503',
    });
    expect(fake.calls.filter((call) => call.method === 'PATCH')).toHaveLength(5);
  });

  it('reports missing TaskView credentials without burning queued attempts', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7 }]);
    await seedOutcome(root, makeOutcome('req-1'));
    await linkTask(fake, 7, 42, 'req-1');
    const env = { TASKVIEW_URL: fake.url };
    const report = await reconcileBridge(root, { env, now: T0 });
    expect(report.ok).toBe(false);
    expect(report.failures).toEqual([
      { workItemId: '*', error: 'TASKVIEW_URL and TASKVIEW_TOKEN must be set' },
    ]);
    expect(report.drain).toMatchObject({ processed: 0 });
    const job = Object.values((await loadBridgeState(root, env)).outbox)[0]!;
    expect(job).toMatchObject({ status: 'pending', attempts: 0 });
  });

  it('fails closed on corrupt bridge state without rewriting it', async () => {
    fake = await createFakeTaskView([{ id: 42, goalId: 7 }]);
    const file = bridgeStatePath(root, envFor(fake));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json', 'utf8');
    await expect(loadBridgeState(root, envFor(fake))).rejects.toBeInstanceOf(BridgeStateError);
    await expect(
      receiveTaskViewWebhook({
        projectRoot: root,
        rawBody: '{}',
        signature: 'sha256=bad',
        secret: SECRET,
        env: envFor(fake),
        now: T0,
      }),
    ).resolves.toMatchObject({ ok: false, reason: 'invalid-signature' });
    const body = JSON.stringify({ event: 'webhook.test', timestamp: T0.toISOString() });
    await expect(
      receiveTaskViewWebhook({
        projectRoot: root,
        rawBody: body,
        signature: signTaskViewWebhook(body, SECRET),
        secret: SECRET,
        env: envFor(fake),
        now: T0,
      }),
    ).rejects.toBeInstanceOf(BridgeStateError);
    expect(await fs.readFile(file, 'utf8')).toBe('{not json');
  });
});
