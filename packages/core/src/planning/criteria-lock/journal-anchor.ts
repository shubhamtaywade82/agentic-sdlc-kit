// packages/core/src/planning/criteria-lock/journal-anchor.ts
//
// The journal anchor: the last lock hash the journal recorded for a feature.
// The journal is the second witness for the lock: a lock whose hash it never
// recorded was rewritten without a human acceptance.

import { readJournal } from '../../workflows/journal.js';

/**
 * The last criteria hash the journal recorded, when it recorded any.
 * An unreadable journal yields undefined: observability, never authority.
 */
export async function lastJournaledLockHash(
  projectRoot: string,
  featureId: string,
): Promise<string | undefined> {
  const journalRes = await readJournal(projectRoot, featureId);
  if (!journalRes.ok) {
    // Observability, never authority: an unreadable journal downgrades
    // the cross-check (documented in ADR-0033), exactly like the
    // journal-failure tolerance elsewhere in the workflow.
    return undefined;
  }
  let last: string | undefined;
  for (const event of journalRes.value) {
    if (event.kind !== 'criteria.locked' && event.kind !== 'criteria.accepted') continue;
    const candidate = event.payload['lockHash'];
    if (typeof candidate === 'string' && candidate.length > 0) last = candidate;
  }
  return last;
}
