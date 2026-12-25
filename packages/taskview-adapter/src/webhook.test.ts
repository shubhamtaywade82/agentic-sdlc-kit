import { describe, expect, it } from 'vitest';
import {
  parseTaskViewWebhook,
  signTaskViewWebhook,
  verifyAndParseTaskViewWebhook,
  verifyTaskViewWebhookSignature,
} from './webhook.js';
import { taskViewTaskToWorkRequest } from './mapping.js';

const secret = 'webhook-secret';
const payload = {
  event: 'task.updated',
  timestamp: '2026-12-25T12:00:00.000Z',
  task: {
    id: 42,
    goalId: 7,
    description: 'Fix login bug',
    complete: false,
    statusId: 5,
    priorityId: 2,
    tags: [1, 3],
    assignedUsers: [10, 22],
    subtasks: [],
  },
  changes: { statusId: 5 },
  initiatorId: 1,
};

describe('webhook signature verification', () => {
  it('signs and verifies the raw body with HMAC-SHA256', () => {
    const body = JSON.stringify(payload);
    const signature = signTaskViewWebhook(body, secret);
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifyTaskViewWebhookSignature(body, signature, secret)).toBe(true);
  });

  it('rejects a tampered body, the wrong secret, a missing signature, and malformed input', () => {
    const body = JSON.stringify(payload);
    const signature = signTaskViewWebhook(body, secret);
    expect(verifyTaskViewWebhookSignature(`${body} `, signature, secret)).toBe(false);
    expect(verifyTaskViewWebhookSignature(body, signature, 'other-secret')).toBe(false);
    expect(verifyTaskViewWebhookSignature(body, undefined, secret)).toBe(false);
    expect(verifyTaskViewWebhookSignature(body, 'sha256=abc', secret)).toBe(false);
    expect(verifyTaskViewWebhookSignature(body, signature, '')).toBe(false);
  });
});

describe('webhook event parsing', () => {
  it('verifies and parses a task.updated event, then maps it to a WorkRequest', () => {
    const body = JSON.stringify(payload);
    const result = verifyAndParseTaskViewWebhook({
      rawBody: body,
      signature: signTaskViewWebhook(body, secret),
      secret,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.event.event).toBe('task.updated');
    if (result.event.event !== 'task.updated') return;
    expect(result.event.changes).toEqual({ statusId: 5 });
    const request = taskViewTaskToWorkRequest(result.event.task, {
      recordedAt: '2026-12-25T00:00:00.000Z',
    });
    expect(request.id).toBe('taskview:goal:7:task:42');
  });

  it('parses task.created, task.deleted, and webhook.test events', () => {
    const created = parseTaskViewWebhook(
      JSON.stringify({ event: 'task.created', timestamp: 't', task: payload.task }),
    );
    expect(created.ok).toBe(true);

    const deleted = parseTaskViewWebhook(
      JSON.stringify({ event: 'task.deleted', timestamp: 't', taskId: 42, goalId: 7 }),
    );
    expect(deleted.ok).toBe(true);

    const test = parseTaskViewWebhook(
      JSON.stringify({ event: 'webhook.test', timestamp: 't', data: { message: 'hi' } }),
    );
    expect(test.ok).toBe(true);
  });

  it('accepts the goalId: 0 fallback on task.deleted', () => {
    const deleted = parseTaskViewWebhook(
      JSON.stringify({ event: 'task.deleted', timestamp: 't', taskId: 42, goalId: 0 }),
    );
    expect(deleted.ok).toBe(true);
    if (deleted.ok && deleted.event.event === 'task.deleted') {
      expect(deleted.event.goalId).toBe(0);
    }
  });

  it('tolerates additive TaskView fields and strips them from the typed event', () => {
    const body = JSON.stringify({
      ...payload,
      futureRootField: { nested: true },
      task: { ...payload.task, futureTaskField: 'ignored' },
    });
    const result = parseTaskViewWebhook(body);
    expect(result.ok).toBe(true);
    if (!result.ok || result.event.event !== 'task.updated') return;
    expect(Object.keys(result.event)).not.toContain('futureRootField');
    expect(Object.keys(result.event.task)).not.toContain('futureTaskField');
  });

  it('rejects bad signatures before parsing the body', () => {
    const result = verifyAndParseTaskViewWebhook({
      rawBody: '{not json',
      signature: 'sha256=deadbeef',
      secret,
    });
    expect(result).toEqual({ ok: false, reason: 'invalid-signature' });
  });

  it('distinguishes invalid JSON from an unsupported event', () => {
    const invalidJson = parseTaskViewWebhook('{not json');
    expect(invalidJson).toEqual({ ok: false, reason: 'invalid-json' });

    const unknownEvent = parseTaskViewWebhook(
      JSON.stringify({ event: 'sprint.completed', timestamp: 't' }),
    );
    expect(unknownEvent).toEqual({ ok: false, reason: 'invalid-event' });

    const malformedTask = parseTaskViewWebhook(
      JSON.stringify({ event: 'task.created', timestamp: 't', task: { id: 'x' } }),
    );
    expect(malformedTask).toEqual({ ok: false, reason: 'invalid-event' });
  });
});
