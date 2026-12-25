import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signTaskViewWebhook } from '@agentic-sdlc-kit/taskview-adapter';
import { bridgeStatePath, loadBridgeState } from './state.js';
import {
  startTaskViewWebhookServer,
  type StartedWebhookServer,
} from './webhook-server.js';

const T0 = new Date('2026-12-25T12:00:00.000Z');
const SECRET = 'whsec_receiver_test';
const EVENT = {
  event: 'task.updated',
  timestamp: T0.toISOString(),
  task: { id: 42, goalId: 7, description: 'Fix crash', complete: false },
};

let root: string;
let server: StartedWebhookServer | null = null;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-taskview-webhook-'));
});

afterEach(async () => {
  if (server !== null) await server.close();
  server = null;
  await fs.rm(root, { recursive: true, force: true });
});

async function start(): Promise<StartedWebhookServer> {
  server = await startTaskViewWebhookServer({
    projectRoot: root,
    secret: SECRET,
    env: {},
    now: () => T0,
    port: 0,
    host: '127.0.0.1',
    maxBodyBytes: 1_000,
  });
  return server;
}

function baseUrl(started: StartedWebhookServer): string {
  return `http://${started.host}:${started.port}`;
}

function post(
  started: StartedWebhookServer,
  rawBody: string,
  signature: string | undefined,
  target = started.url,
): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (signature !== undefined) headers['x-webhook-signature'] = signature;
  return fetch(target, { method: 'POST', headers, body: rawBody });
}

describe('TaskView webhook HTTP receiver', () => {
  it('verifies raw-body HMAC, persists pending inbox entries, and deduplicates replays', async () => {
    const started = await start();
    const rawBody = JSON.stringify(EVENT);
    const first = await post(started, rawBody, signTaskViewWebhook(rawBody, SECRET));
    expect(first.status).toBe(202);
    expect(await first.json()).toEqual({
      ok: true,
      status: 'accepted',
      event: 'task.updated',
      duplicate: false,
    });

    const reformatted = JSON.stringify(EVENT, null, 2);
    const replay = await post(started, reformatted, signTaskViewWebhook(reformatted, SECRET));
    expect(replay.status).toBe(202);
    expect(await replay.json()).toMatchObject({ ok: true, status: 'duplicate', duplicate: true });

    const state = await loadBridgeState(root, {});
    expect(Object.values(state.inbox)).toHaveLength(1);
    expect(Object.values(state.inbox)[0]).toMatchObject({
      status: 'pending',
      event: { event: 'task.updated', task: { id: 42, goalId: 7 } },
    });
    expect(state.outbox).toEqual({});
    expect(state.links).toEqual({});
  });

  it('rejects missing/bad signatures, invalid payloads, oversized bodies, methods and paths', async () => {
    const started = await start();
    const rawBody = JSON.stringify(EVENT);

    const unsigned = await post(started, rawBody, undefined);
    expect(unsigned.status).toBe(401);
    expect(await unsigned.json()).toEqual({ ok: false, error: 'invalid-signature' });

    const wrongSecret = await post(started, rawBody, signTaskViewWebhook(rawBody, 'wrong'));
    expect(wrongSecret.status).toBe(401);

    const tampered = await post(started, `${rawBody} `, signTaskViewWebhook(rawBody, SECRET));
    expect(tampered.status).toBe(401);

    const invalidJson = '{not json';
    const badJson = await post(started, invalidJson, signTaskViewWebhook(invalidJson, SECRET));
    expect(badJson.status).toBe(400);
    expect(await badJson.json()).toEqual({ ok: false, error: 'invalid-json' });

    const unsupportedBody = JSON.stringify({
      event: 'task.assigneesChanged',
      timestamp: T0.toISOString(),
    });
    const unsupported = await post(
      started,
      unsupportedBody,
      signTaskViewWebhook(unsupportedBody, SECRET),
    );
    expect(unsupported.status).toBe(400);
    expect(await unsupported.json()).toEqual({ ok: false, error: 'invalid-event' });

    const oversized = 'x'.repeat(1_001);
    const tooLarge = await post(started, oversized, signTaskViewWebhook(oversized, SECRET));
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toEqual({ ok: false, error: 'too-large' });

    const get = await fetch(started.url);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    expect(await get.json()).toEqual({ ok: false, error: 'method-not-allowed' });

    const wrongPath = await post(
      started,
      rawBody,
      signTaskViewWebhook(rawBody, SECRET),
      `${baseUrl(started)}/other`,
    );
    expect(wrongPath.status).toBe(404);
    expect(await wrongPath.json()).toEqual({ ok: false, error: 'not-found' });

    expect((await loadBridgeState(root, {})).inbox).toEqual({});
  });

  it('fails closed with 500 when bridge state is corrupt', async () => {
    const started = await start();
    const stateFile = bridgeStatePath(root, {});
    await fs.mkdir(path.dirname(stateFile), { recursive: true });
    await fs.writeFile(stateFile, '{not json', 'utf8');

    const rawBody = JSON.stringify(EVENT);
    const response = await post(started, rawBody, signTaskViewWebhook(rawBody, SECRET));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, error: 'state-unavailable' });
    expect(await fs.readFile(stateFile, 'utf8')).toBe('{not json');
  });
});
