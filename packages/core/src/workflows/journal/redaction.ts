import { DEFAULT_REDACTION_POLICY, redactSecrets } from '../../secret-guard/redactor.js';

const MAX_REDACTION_DEPTH = 12;

function isPlainRecord(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return redactSecrets(value, DEFAULT_REDACTION_POLICY, 'tool-output').redactedText;
  }
  if (value === null || typeof value !== 'object') return value;
  if (!Array.isArray(value) && !isPlainRecord(value)) return value;
  if (depth >= MAX_REDACTION_DEPTH || seen.has(value)) return '[TRUNCATED]';
  seen.add(value);
  if (Array.isArray(value)) {
    const arr = value.map((item) => redactValue(item, depth + 1, seen));
    seen.delete(value);
    return arr;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = redactValue(v, depth + 1, seen);
  seen.delete(value);
  return out;
}

/** Defensively redact every string in the payload (recursively) at the boundary. */
export function redactPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return redactValue(payload, 0, new WeakSet()) as Record<string, unknown>;
}
