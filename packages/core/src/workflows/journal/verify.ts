import { promises as fs } from 'node:fs';
import { Errors, JournalEventSchema, type JournalEvent, type Result } from '@agentic-sdlc-kit/contracts';
import { readAnchor } from './anchor.js';
import { eventDigest } from './digest.js';
import { journalPath } from './paths.js';
import type { JournalVerification } from './types.js';

/** Read and validate every event of a run's journal. */
export async function readJournal(
  projectRoot: string,
  featureId: string,
): Promise<Result<JournalEvent[]>> {
  const file = journalPath(projectRoot, featureId);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return {
      ok: false,
      error: Errors.contractInvalid(`No journal found for ${featureId} at ${file}`),
    };
  }
  const events: JournalEvent[] = [];
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  for (const [i, line] of lines.entries()) {
    try {
      const parsed = JSON.parse(line) as unknown;
      const checked = JournalEventSchema.safeParse(parsed);
      if (!checked.success) {
        return {
          ok: false,
          error: Errors.contractInvalid(
            `Journal ${featureId} line ${i + 1} violates the event contract`,
          ),
        };
      }
      events.push(checked.data);
    } catch {
      return {
        ok: false,
        error: Errors.contractInvalid(`Journal ${featureId} line ${i + 1} is not valid JSON`),
      };
    }
  }
  return { ok: true, value: events };
}

/** First chain violation (seq continuity, prevHash linkage, digest), or undefined when the chain holds. */
function findChainViolation(
  events: readonly JournalEvent[],
  featureId: string,
): Result<never> | undefined {
  let prevHash: string = 'GENESIS';
  let expectedSeq = 0;
  for (const e of events) {
    const violation = (reason: string): Result<never> => ({
      ok: false,
      error: Errors.contractInvalid(
        `Journal chain violation for ${featureId} at seq ${e.seq}: ${reason}`,
      ),
    });
    if (e.seq !== expectedSeq) return violation(`expected seq ${expectedSeq} but found ${e.seq}`);
    if (e.prevHash !== prevHash) {
      return violation(`prevHash does not link to the previous event's hash`);
    }
    const { hash, ...eventWithoutHash } = e;
    if (eventDigest(eventWithoutHash) !== hash) {
      return violation(`hash does not match the canonical serialization of the event`);
    }
    prevHash = hash;
    expectedSeq++;
  }
  return undefined;
}

/**
 * Verify the chain: seq continuity from 0, prevHash linkage, and hash
 * recomputation for every event. Reports the first violation with its
 * seq. An empty-but-present journal verifies as valid with 0 events.
 *
 * Honest limit: the chain detects modification, insertion, and
 * reordering. Tail truncation alone is not detectable from the chain
 * (ADR-0021 §3.4) — so every successful append also persists a tail
 * anchor (seq + lastHash) beside the journal, and this check compares
 * it (WF-05). A truncated-and-rechained journal still verifies its
 * chain, but `anchor: 'truncated'` reports the evidence.
 */
export async function verifyJournal(
  projectRoot: string,
  featureId: string,
): Promise<Result<JournalVerification>> {
  const eventsRes = await readJournal(projectRoot, featureId);
  if (!eventsRes.ok) return eventsRes;

  const events = eventsRes.value;
  const violation = findChainViolation(events, featureId);
  if (violation) return violation;
  const anchor = await readAnchor(projectRoot, featureId);
  const lastHash = events[events.length - 1]?.hash;
  const anchorState: JournalVerification['anchor'] =
    anchor === undefined ? 'absent' : anchor.hash === lastHash ? 'match' : 'truncated';
  return {
    ok: true,
    value: { eventCount: events.length, lastHash, anchor: anchorState, anchorHash: anchor?.hash },
  };
}
