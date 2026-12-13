// plugins/sdlc-dashboard/src/dashboard/aggregate.ts
//
// Shared rules for the cross-run tabs (Metrics, Delivery). A total is a number
// only when every record behind it was read: one unknown term makes the sum
// UNKNOWN, because a sum over part of the data would read as the whole.

import type { SectionStatus } from '../snapshot/types';

const RANK: Record<SectionStatus, number> = { ok: 0, partial: 1, unavailable: 2 };

/** The weakest status among the sections a view draws from. */
export function worstStatus(statuses: readonly SectionStatus[]): SectionStatus {
  return statuses.reduce<SectionStatus>((worst, s) => (RANK[s] > RANK[worst] ? s : worst), 'ok');
}

/** Sums known counts; a single null term makes the sum null (UNKNOWN). */
export function sumKnown(values: readonly (number | null)[]): number | null {
  if (values.some((v) => v === null)) return null;
  return values.reduce<number>((total, v) => total + (v ?? 0), 0);
}

/**
 * Counts a list by key, with zero for every key that does not occur. `values` is
 * bound with NoInfer to the keys' union, so a value outside the keys is a compile
 * error. At runtime it would count NaN, and no line prints that key, so the total
 * would quietly lose it.
 */
export function tally<K extends string>(keys: readonly K[], values: readonly NoInfer<K>[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const v of values) counts[v] += 1;
  return counts;
}

/** A count drawn from read records; UNKNOWN when its section was not read, never zero. */
export function readCount(status: SectionStatus, value: number | null): string {
  return status === 'unavailable' || value === null ? 'UNKNOWN' : String(value);
}

/** `key n · key n` in the given order, each count read under the section's status. */
export function tallyText<K extends string>(
  status: SectionStatus,
  counts: Record<K, number>,
  keys: readonly K[],
): string {
  return keys.map((k) => `${k} ${readCount(status, counts[k])}`).join(' · ');
}
