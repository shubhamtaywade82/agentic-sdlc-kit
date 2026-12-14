import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  JOURNAL_SCHEMA_VERSION,
  JournalEventSchema,
  type JournalEvent,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { withDirectoryLock } from '../../locking/directory-lock.js';
import { readTail } from '../journal-tail.js';
import { writeAnchor } from './anchor.js';
import { eventDigest } from './digest.js';
import { journalPath } from './paths.js';
import { redactPayload } from './redaction.js';
import type { JournalAppendInput } from './types.js';

async function writeLockedEvent(
  file: string,
  input: JournalAppendInput,
): Promise<Result<JournalEvent>> {
  const tail = await readTail(file);
  const seq = tail ? tail.seq + 1 : 0;
  const event: Omit<JournalEvent, 'hash'> = {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    seq,
    ts: input.ts ?? new Date().toISOString(),
    featureId: input.featureId,
    ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
    kind: input.kind,
    actor: input.actor,
    payload: redactPayload(input.payload),
    prevHash: tail ? tail.hash : 'GENESIS',
  };
  const full: JournalEvent = { ...event, hash: eventDigest(event) };
  const checked = JournalEventSchema.safeParse(full);
  if (!checked.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Journal event failed its own contract for ${input.featureId} seq ${seq}: ${checked.error.message}`,
      ),
    };
  }
  await fs.appendFile(file, `${JSON.stringify(full)}\n`, 'utf8');
  return { ok: true, value: full };
}

/**
 * Append one event to the run's journal. NEVER throws: an IO failure is
 * returned as an error Result and the caller continues (observability
 * must not block the workflow). Concurrent writers serialize through the
 * shared directory lock, so the seq/prevHash chain cannot fork.
 */
export async function appendJournalEvent(
  projectRoot: string,
  input: JournalAppendInput,
): Promise<Result<JournalEvent>> {
  const file = journalPath(projectRoot, input.featureId);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    return await withDirectoryLock(`${file}.lock`, async () => {
      const res = await writeLockedEvent(file, input);
      if (res.ok) {
        // Persist the tail anchor while still holding the lock, so the
        // anchor and the journal tail can't disagree due to interleaving
        // appends (WF-05). Best effort: a failure never blocks the append.
        await writeAnchor(projectRoot, input.featureId, res.value);
      }
      return res;
    });
  } catch (err) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Journal append failed for ${input.featureId} (${input.kind}): ${String(err)}`,
      ),
    };
  }
}
