// packages/core/src/constitution/baseline-diff.ts
//
// Diff between the accepted baseline and the violations found now
// (ADR-0023 §4, platform roadmap Phase 1D). Added entries loosen the gate and
// need an explicit accept. Removed entries tighten it.

import type { BaselineEntry } from '@agentic-sdlc-kit/contracts';

export interface BaselineChange {
  readonly before: BaselineEntry;
  readonly after: BaselineEntry;
}

export interface BaselineDiffResult {
  readonly added: BaselineEntry[];
  readonly removed: BaselineEntry[];
  readonly changed: BaselineChange[];
}

function keyOf(e: BaselineEntry): string {
  return [e.ruleId, e.path, e.fingerprint].join('\u0000');
}

function sorted(list: BaselineEntry[]): BaselineEntry[] {
  return list.sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

/** Pure. `current` is the accepted baseline; `proposed` is what would be accepted. */
export function diffBaseline(
  current: readonly BaselineEntry[],
  proposed: readonly BaselineEntry[],
): BaselineDiffResult {
  const before = new Map(current.map((e) => [keyOf(e), e]));
  const after = new Map(proposed.map((e) => [keyOf(e), e]));
  const added: BaselineEntry[] = [];
  const changed: BaselineChange[] = [];
  for (const [key, entry] of after) {
    const old = before.get(key);
    if (old === undefined) added.push(entry);
    else if (old.count !== entry.count) changed.push({ before: old, after: entry });
  }
  const removed = [...before].filter(([key]) => !after.has(key)).map(([, e]) => e);
  return {
    added: sorted(added),
    removed: sorted(removed),
    changed: changed.sort((a, b) => keyOf(a.after).localeCompare(keyOf(b.after))),
  };
}
