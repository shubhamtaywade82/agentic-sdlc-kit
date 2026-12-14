import { createHash } from 'node:crypto';
import type { JournalEvent } from '@agentic-sdlc-kit/contracts';

/**
 * Deterministic serialization: object keys sorted recursively, no
 * whitespace. Identical events serialize identically across kit
 * versions, so a chain verified today still verifies next year.
 */
/** Key-sorted JSON: the one serialization both the journal hash and any other digest rely on. */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(record[k])}`).join(',')}}`;
}

export function eventDigest(event: Omit<JournalEvent, 'hash'>): string {
  return createHash('sha256').update(canonicalize(event), 'utf8').digest('hex');
}
