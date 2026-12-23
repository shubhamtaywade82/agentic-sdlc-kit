import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KitCompletionVerdictSchema, WorkRouteSchema } from '@agentic-sdlc-kit/contracts';
import { featureRunPath } from '@agentic-sdlc-kit/core';
import { featureCommand } from '../../commands/feature.js';
import { journalCommand } from '../../commands/journal.js';
import type { Command } from '../../commands/types.js';
import { createWorkCommand } from '../../commands/work.js';

const FIXTURE_REPO = fileURLToPath(
  new URL(
    '../../../../../fixtures/universal-engineering-orchestration/ae05-governed-feature/repo',
    import.meta.url,
  ),
);
// The manifest's representativeRequest, typographic apostrophe included.
const REQUEST = 'Implement this feature using the repository’s existing conventions.';
const FEATURE = 'FEAT-101';

const CANCEL_TEST = `const test = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../src/orders.js');

test('cancelOrder is exported', () => {
  assert.equal(typeof orders.cancelOrder, 'function');
});

test('cancelling an open order sets its status to cancelled', () => {
  const store = orders.createStore();
  orders.placeOrder(store, { id: 'a', items: [] });
  assert.equal(orders.cancelOrder(store, 'a').status, 'cancelled');
  assert.equal(orders.listOrders(store)[0].status, 'cancelled');
});

test('cancelling an unknown or already cancelled order throws', () => {
  const store = orders.createStore();
  orders.placeOrder(store, { id: 'a', items: [] });
  assert.throws(() => orders.cancelOrder(store, 'missing'), /unknown order id: missing/);
  orders.cancelOrder(store, 'a');
  assert.throws(() => orders.cancelOrder(store, 'a'), /order already cancelled: a/);
});
`;

const ORDERS_WITH_CANCEL = `function createStore() {
  return { orders: [] };
}

function placeOrder(store, { id, items }) {
  if (store.orders.some((order) => order.id === id)) {
    throw new Error(\`duplicate order id: \${id}\`);
  }
  const order = { id, items, status: 'open' };
  store.orders.push(order);
  return order;
}

function listOrders(store) {
  return store.orders;
}

function cancelOrder(store, id) {
  const order = store.orders.find((entry) => entry.id === id);
  if (!order) throw new Error(\`unknown order id: \${id}\`);
  if (order.status === 'cancelled') throw new Error(\`order already cancelled: \${id}\`);
  order.status = 'cancelled';
  return order;
}

module.exports = { createStore, placeOrder, listOrders, cancelOrder };
`;

let repo = '';
let scratch = '';

function git(args: readonly string[]): string {
  const identity = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t'];
  return execFileSync('git', ['-C', repo, ...identity, '-c', 'commit.gpgsign=false', ...args], {
    encoding: 'utf8',
  }).trim();
}

/** Runs a kit command in the scenario repository and returns its exit code and output. */
async function run(command: Command, argv: readonly string[]) {
  let out = '';
  let err = '';
  const result = await command.run({
    argv,
    cwd: repo,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { exitCode: result.exitCode, out, err };
}

/** Drives start, red, green and refactor for TASK-001; returns the start output. */
async function implementCancelOrder() {
  const start = await run(featureCommand, [FEATURE, 'start']);
  expect(start.exitCode).toBe(0);
  await fs.writeFile(path.join(repo, 'test', 'orders.cancel.test.js'), CANCEL_TEST);
  expect((await run(featureCommand, [FEATURE, 'red', 'TASK-001'])).exitCode).toBe(0);
  await fs.writeFile(path.join(repo, 'src', 'orders.js'), ORDERS_WITH_CANCEL);
  expect((await run(featureCommand, [FEATURE, 'green', 'TASK-001'])).exitCode).toBe(0);
  expect((await run(featureCommand, [FEATURE, 'refactor', 'TASK-001'])).exitCode).toBe(0);
  return start;
}

/** A schema v1 run state from before records, pinning and journals: done, with no evidence. */
async function writeLegacyRun(): Promise<void> {
  const statePath = featureRunPath(repo, FEATURE);
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  const legacy = {
    schemaVersion: 1,
    featureId: FEATURE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: { 'TASK-001': { taskId: 'TASK-001', phase: 'completed', records: [] } },
  };
  await fs.writeFile(statePath, JSON.stringify(legacy, null, 2));
}

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae05-repo-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae05-scratch-'));
  await fs.cp(FIXTURE_REPO, repo, { recursive: true });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  // No trusted Kit config is read, and the run state stays inside the copy.
  vi.stubEnv('XDG_CONFIG_HOME', scratch);
  vi.stubEnv('KIT_STATE_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('AE-05: implement a feature through the governed path', () => {
  it('should route the plain request to the governed feature run (AE-05-A01)', async () => {
    const res = await run(createWorkCommand(), ['route', REQUEST, '--json']);
    expect(res.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(res.out));
    expect(route.kinds[0]?.kind).toBe('feature');
    expect(route.governedRun).toBe('feature');
    expect(route.verification).toBe('red-green-refactor');
    expect(route.posture.ceiling).toBe('R1');
  });

  it('should complete the run with an approved verdict and no commit or tag (AE-05-A03, A06, A07, A11, A12)', async () => {
    const start = await implementCancelOrder();
    expect(start.out).toContain('Acceptance criteria locked (1 task(s)');
    const verify = await run(featureCommand, [FEATURE, 'verify']);
    expect(verify.exitCode).toBe(0);
    expect(verify.out).toContain('red:failed green:passed refactor:passed');
    const journal = await run(journalCommand, [FEATURE, '--verify', '--json']);
    expect(journal.exitCode).toBe(0);
    const { completionVerdict } = JSON.parse(journal.out) as { completionVerdict: unknown };
    expect(KitCompletionVerdictSchema.parse(completionVerdict).verdict).toBe('approved');
    expect(git(['rev-list', '--count', 'HEAD'])).toBe('1');
    expect(git(['tag'])).toBe('');
  });

  it('should refuse verify when a planned file changes after the final check (AE-05-A07)', async () => {
    await implementCancelOrder();
    await fs.appendFile(path.join(repo, 'src', 'orders.js'), '\n// edited after the final check\n');
    const verify = await run(featureCommand, [FEATURE, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.err).toContain('verification evidence is stale for tasks [TASK-001]');
  });

  it('should distinguish a new feature from an existing-feature expansion (AE-05-A02)', async () => {
    const newFeature = await run(createWorkCommand(), ['route', 'Implement a new export feature for orders.', '--json']);
    expect(newFeature.exitCode).toBe(0);
    const newRoute = WorkRouteSchema.parse(JSON.parse(newFeature.out));
    expect(newRoute.kinds[0]?.kind).toBe('feature');

    const expand = await run(createWorkCommand(), ['route', 'Extend the existing order cancellation feature with bulk cancel.', '--json']);
    expect(expand.exitCode).toBe(0);
    const expandRoute = WorkRouteSchema.parse(JSON.parse(expand.out));
    expect(expandRoute.kinds[0]?.kind).toBe('extend');
  });

  it('should correlate legacy and universal work identities (AE-05-A05)', async () => {
    await implementCancelOrder();
    const journal = await run(journalCommand, [FEATURE, '--json']);
    expect(journal.exitCode).toBe(0);
    const events = JSON.parse(journal.out) as { featureId: string; taskId?: string }[];
    expect(events.some((e) => e.featureId === FEATURE && e.taskId === 'TASK-001')).toBe(true);
  });

  it('should keep a legacy run readable without treating its done task as verified (AE-05-A09, A10)', async () => {
    await writeLegacyRun();
    const status = await run(featureCommand, [FEATURE, 'status']);
    expect(status.exitCode).toBe(0);
    expect(status.out).toContain('TASK-001: completed (0 record(s)) — final check stale');
    const verify = await run(featureCommand, [FEATURE, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.err).toContain(`never pinned, but its run has started`);
    const journal = await run(journalCommand, [FEATURE, '--verify', '--json']);
    expect(journal.exitCode).toBe(1);
    expect(journal.err).toContain(`No journal found for ${FEATURE}`);
  });
});
