// packages/taskview-adapter/src/webhook.ts
//
// TaskView signs every webhook body with HMAC-SHA256 and sends the digest in
// `X-Webhook-Signature: sha256=<hex>`. Verification runs on the raw request
// text, before JSON parsing, exactly as TaskView's own docs require.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { TaskViewWebhookEventSchema, type TaskViewWebhookEvent } from './schemas.js';

export type WebhookRejectReason = 'invalid-signature' | 'invalid-json' | 'invalid-event';

export type WebhookResult =
  | { readonly ok: true; readonly event: TaskViewWebhookEvent }
  | { readonly ok: false; readonly reason: WebhookRejectReason };

export interface VerifyWebhookInput {
  readonly rawBody: string;
  readonly signature: string | undefined;
  readonly secret: string;
}

/** Compute the signature header value for a raw body (also used by tests and mock senders). */
export function signTaskViewWebhook(rawBody: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/** Constant-time signature check. Never throws on malformed input. */
export function verifyTaskViewWebhookSignature(
  rawBody: string,
  signature: string | undefined,
  secret: string,
): boolean {
  if (signature === undefined || secret.length === 0) return false;
  const actual = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  const expected = Buffer.from(signTaskViewWebhook(rawBody, secret), 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Parse a raw webhook body; rejects JSON that is not a supported event shape. */
export function parseTaskViewWebhook(rawBody: string): WebhookResult {
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { ok: false, reason: 'invalid-json' };
  }
  const parsed = TaskViewWebhookEventSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, reason: 'invalid-event' };
  return { ok: true, event: parsed.data };
}

/** Verify the signature first, then parse the event. */
export function verifyAndParseTaskViewWebhook(input: VerifyWebhookInput): WebhookResult {
  if (!verifyTaskViewWebhookSignature(input.rawBody, input.signature, input.secret)) {
    return { ok: false, reason: 'invalid-signature' };
  }
  return parseTaskViewWebhook(input.rawBody);
}
