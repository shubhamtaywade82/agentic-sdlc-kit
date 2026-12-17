import type { CompactionInvariant } from '@agentic-sdlc-kit/contracts';

export interface CompactionSection {
  readonly id: string;
  /** One of the §11.2 invariants when this section must never be dropped. */
  readonly invariant?: CompactionInvariant;
  readonly tokens: number;
  readonly text: string;
}

export interface CompactionResult {
  readonly ok: boolean;
  readonly kept: readonly CompactionSection[];
  readonly dropped: readonly CompactionSection[];
  readonly totalTokens: number;
  readonly violations: readonly string[];
}

function validTokens(section: CompactionSection): boolean {
  return Number.isFinite(section.tokens) && section.tokens >= 0;
}

/**
 * Compacts context to a token budget while preserving every §11.2 invariant
 * section verbatim. Optional sections fill the remaining budget in order and
 * the rest are dropped. If invariants alone exceed the budget, nothing is
 * dropped and the result reports the violation (never a silent rewrite).
 */
export function compactContext(
  sections: readonly CompactionSection[],
  budgetTokens: number,
): CompactionResult {
  const violations: string[] = [];
  if (!Number.isFinite(budgetTokens) || budgetTokens < 0) {
    violations.push(`invalid budget ${budgetTokens}`);
    return { ok: false, kept: [], dropped: [...sections], totalTokens: 0, violations };
  }
  const usable = sections.filter((s) => {
    if (validTokens(s)) return true;
    violations.push(`section ${s.id}: invalid token count ${s.tokens}`);
    return false;
  });
  const invariants = usable.filter((s) => s.invariant !== undefined);
  const optional = usable.filter((s) => s.invariant === undefined);
  const kept: CompactionSection[] = [...invariants];
  const dropped: CompactionSection[] = [];
  let totalTokens = invariants.reduce((sum, s) => sum + s.tokens, 0);
  if (totalTokens > budgetTokens) {
    violations.push(`invariants total ${totalTokens} exceeds budget ${budgetTokens}`);
  }
  for (const section of optional) {
    if (totalTokens + section.tokens <= budgetTokens) {
      kept.push(section);
      totalTokens += section.tokens;
    } else {
      dropped.push(section);
    }
  }
  return { ok: violations.length === 0, kept, dropped, totalTokens, violations };
}
