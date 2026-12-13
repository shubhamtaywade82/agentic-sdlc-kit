// packages/core/src/workflows/journal-trust.ts
//
// The journal a gate may trust (B-01 c). `readJournal` is the plain reader that `kit journal --verify`
// diagnoses with. A gate reads through here instead: it must never take a history whose hash chain
// fails, or whose tail is behind the anchor the last append recorded. A shortened or rewritten journal
// is then a refusal, not a quietly shorter record.
//
// The read runs under the journal's directory lock, the same lock appends take. Without it, a read
// that lands between an append and its anchor write would see the tail one event ahead of the anchor,
// and refuse a journal that is intact.

import { Errors, type JournalEvent, type Result } from '@agentic-sdlc-kit/contracts';
import { withDirectoryLock } from '../locking/directory-lock.js';
import { journalPath, readJournal, verifyJournal } from './journal.js';

export async function readTrustedJournal(
  projectRoot: string,
  featureId: string,
): Promise<Result<JournalEvent[]>> {
  const file = journalPath(projectRoot, featureId);
  try {
    return await withDirectoryLock(`${file}.lock`, async (): Promise<Result<JournalEvent[]>> => {
      const verified = await verifyJournal(projectRoot, featureId);
      if (!verified.ok) return { ok: false, error: verified.error };
      if (verified.value.anchor === 'truncated') {
        return {
          ok: false,
          error: Errors.contractInvalid(
            `Journal ${featureId} is behind its tail anchor: it was truncated or rewound after the last ` +
              `append. A gate refuses a shortened history rather than read it. Inspect ` +
              `\`kit journal ${featureId} --verify\`.`,
          ),
        };
      }
      return readJournal(projectRoot, featureId);
    });
  } catch (err) {
    return {
      ok: false,
      error: Errors.contractInvalid(`Journal read failed for ${featureId}: ${String(err)}`),
    };
  }
}
