// packages/core/src/constitution/ratchet.ts
//
// Ratchet (ADR-0023 §4): only violations beyond the accepted baseline count
// as new. Identical violations share a fingerprint, so acceptance is counted
// per (rule, path, fingerprint): a new copy in an already-baselined file is
// flagged even though its fingerprint is known.

import type { BaselineEntry, RuleViolation } from '@agentic-sdlc-kit/contracts';

export interface RatchetOutcome {
  readonly newViolations: readonly RuleViolation[];
  readonly baselined: number;
  // Accepted occurrences that no longer exist. Reported so the baseline can
  // be ratcheted down, never silently kept.
  readonly staleBaselineCount: number;
}

type Keyed = Pick<RuleViolation, 'ruleId' | 'path' | 'fingerprint'>;

function keyOf(v: Keyed): string {
  return [v.ruleId, v.path, v.fingerprint].join('\u0000');
}

function byLocation(a: RuleViolation, b: RuleViolation): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  return (a.line ?? 0) - (b.line ?? 0);
}

/** Pure. Violations are consumed against the baseline in source order. */
export function applyRatchet(
  violations: readonly RuleViolation[],
  baseline: readonly BaselineEntry[],
): RatchetOutcome {
  const allowance = new Map<string, number>();
  for (const entry of baseline) {
    const key = keyOf(entry);
    allowance.set(key, (allowance.get(key) ?? 0) + entry.count);
  }
  const newViolations: RuleViolation[] = [];
  let baselined = 0;
  for (const violation of [...violations].sort(byLocation)) {
    const key = keyOf(violation);
    const left = allowance.get(key) ?? 0;
    if (left > 0) {
      allowance.set(key, left - 1);
      baselined += 1;
    } else {
      newViolations.push(violation);
    }
  }
  let staleBaselineCount = 0;
  for (const left of allowance.values()) staleBaselineCount += left;
  return { newViolations, baselined, staleBaselineCount };
}
