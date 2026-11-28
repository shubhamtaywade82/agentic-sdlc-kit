// packages/core/src/constitution/baseline-draft.ts
//
// Turns current violations into baseline entries (ADR-0023 §4). Used only by
// `kit rules baseline`, which previews the draft and writes it only on an
// explicit --accept.

import type { BaselineEntry, RuleResult } from '@agentic-sdlc-kit/contracts';

export function draftBaselineEntries(results: readonly RuleResult[]): BaselineEntry[] {
  const counts = new Map<string, BaselineEntry>();
  for (const result of results) {
    for (const v of result.violations) {
      const key = [v.ruleId, v.path, v.fingerprint].join('\u0000');
      const existing = counts.get(key);
      if (existing) {
        counts.set(key, { ...existing, count: existing.count + 1 });
      } else {
        counts.set(key, { ruleId: v.ruleId, path: v.path, fingerprint: v.fingerprint, count: 1 });
      }
    }
  }
  return [...counts.values()].sort((a, b) =>
    a.ruleId !== b.ruleId ? (a.ruleId < b.ruleId ? -1 : 1) : a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
}
