// packages/core/src/learning/candidates.ts
//
// Turns recorded outcomes into memory candidates (platform roadmap Phase 6, ADR-0025). A candidate
// is evidence, never a rule: it is proposed, expires after a fixed window unless reviewed, and only
// a reviewed Git change can make a rule active. Pure: no file access.

import type { EngineeringMemoryEntry, LearningEvent } from '@agentic-sdlc-kit/contracts';

/** A pattern must recur across this many distinct runs before it becomes a candidate. */
export const MIN_RECURRING_RUNS = 3;
/** Unreviewed candidates expire after this many days. Expiry marks them; it never deletes. */
export const CANDIDATE_TTL_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function memoryCandidateId(kind: 'rule-violation', ruleId: string): string {
  return `candidate-${kind}-${ruleId.toLowerCase()}`;
}

function recurringViolations(events: readonly LearningEvent[]): Map<string, { runs: Set<string>; paths: Set<string> }> {
  const byRule = new Map<string, { runs: Set<string>; paths: Set<string> }>();
  for (const event of events) {
    for (const v of event.ruleViolations) {
      const entry = byRule.get(v.ruleId) ?? { runs: new Set<string>(), paths: new Set<string>() };
      entry.runs.add(event.runId);
      entry.paths.add(v.path);
      byRule.set(v.ruleId, entry);
    }
  }
  return byRule;
}

/**
 * Candidates for rules that violate across several distinct runs. `now` is injected so expiry is
 * deterministic in tests.
 */
export function distillCandidates(events: readonly LearningEvent[], now: Date): EngineeringMemoryEntry[] {
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + CANDIDATE_TTL_DAYS * DAY_MS).toISOString();
  const out: EngineeringMemoryEntry[] = [];
  for (const [ruleId, seen] of [...recurringViolations(events)].sort(([a], [b]) => a.localeCompare(b))) {
    if (seen.runs.size < MIN_RECURRING_RUNS) continue;
    out.push({
      schemaVersion: 1,
      id: memoryCandidateId('rule-violation', ruleId),
      level: 'semantic',
      scope: 'project',
      scopeId: 'project',
      title: `${ruleId} recurs across ${seen.runs.size} runs`,
      content:
        `Rule ${ruleId} was violated in ${seen.runs.size} distinct runs across ${seen.paths.size} file(s). ` +
        'Review whether the rule, its scope or the code is the problem. Activation is a Git change.',
      source: { episodeIds: [], derivation: 'automatic' },
      confidence: Math.min(0.9, 0.5 + 0.1 * seen.runs.size),
      createdAt,
      expiresAt,
      tags: ['candidate', 'status:proposed', `rule:${ruleId}`],
      lifecycle: { state: 'candidate', consecutiveRegressions: 0 },
    });
  }
  return out;
}

/** Candidates whose expiry has passed and that are still unreviewed (no `reviewed` tag). */
export function expiredCandidates(entries: readonly EngineeringMemoryEntry[], now: Date): EngineeringMemoryEntry[] {
  return entries.filter(
    (e) => e.tags.includes('candidate') && !e.tags.includes('reviewed') && e.expiresAt !== undefined && Date.parse(e.expiresAt) <= now.getTime(),
  );
}
