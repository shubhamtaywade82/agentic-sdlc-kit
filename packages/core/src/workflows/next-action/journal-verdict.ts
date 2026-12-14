// packages/core/src/workflows/next-action/journal-verdict.ts
// Whether the journal's final verdict for a run is a pass.

import { readJournal } from '../journal.js';

/**
 * True when the journal's LAST finalize event records a passed final verification.
 * A stale earlier `passed` must not complete a run whose latest finalize failed or
 * whose plan later grew tasks (WF-06): only the most recent verdict counts.
 * A dry-run finalize journals `status: 'dry-run'` (WF-07) — it executed nothing,
 * so it is skipped entirely: never a pass, and never the last verdict either.
 */
export async function journalRecordsPassedFinalize(
  projectRoot: string,
  featureId: string,
): Promise<boolean> {
  const journalRes = await readJournal(projectRoot, featureId);
  if (!journalRes.ok) return false;
  let lastFinalizePassed: boolean | undefined;
  for (const event of journalRes.value) {
    if (event.kind === 'workflow.finalized') {
      if (event.payload['status'] === 'dry-run') continue; // not a verdict
      lastFinalizePassed = event.payload['status'] === 'passed';
    }
  }
  return lastFinalizePassed === true;
}
