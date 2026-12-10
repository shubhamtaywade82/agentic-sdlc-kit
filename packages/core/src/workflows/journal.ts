// packages/core/src/workflows/journal.ts
//
// Hash-chained execution journal (ADR-0021 §3): append-only, per-run
// event log at .ai-kit/journal/feature-runs/<featureId>.jsonl.
//
// Chain rule (contracts/src/observer/journal.ts): every event's `hash`
// is SHA-256 over the canonical serialization of the event without its
// `hash` field; `prevHash` links to the previous event ('GENESIS' for
// seq 0). `verifyJournal` recomputes the chain and reports the first
// violation: a gap, a reordering, a mutation, or a bad digest.
//
// The journal is observability, NEVER authority:
//   - an event never authorizes anything and never substitutes for
//     evidence records (the evidence gate in feature-workflow.ts is the
//     sole authority for phase advancement);
//   - journal write failures NEVER block the workflow — callers receive
//     an error Result and continue (the run-observer invariant:
//     telemetry must not block the chain);
//   - payload strings are re-redacted defensively at the boundary
//     (callers pass pre-redacted evidence; the journal assumes nothing).
//
// Single-writer model: the journal assumes one kit process drives a run
// at a time (the CLI is the only mutation path today). Concurrent
// writers may interleave lines; that is a documented limit, not a
// detected condition.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  JOURNAL_SCHEMA_VERSION,
  JournalEventSchema,
  type JournalActor,
  type JournalEvent,
  type JournalEventKind,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { readTail } from './journal-tail.js';
import { kitStateRoot } from './state-root.js';
import { DEFAULT_REDACTION_POLICY, redactSecrets } from '../secret-guard/redactor.js';

const JOURNAL_DIR = path.join('journal', 'feature-runs');

/** What the caller provides; seq/prevHash/hash are owned by the journal. */
export interface JournalAppendInput {
  readonly featureId: string;
  readonly taskId?: string;
  readonly kind: JournalEventKind;
  readonly actor: JournalActor;
  /** Pre-redacted, bounded detail. Strings are re-redacted defensively. */
  readonly payload: Record<string, unknown>;
  /** Defaults to now; overridable for deterministic tests. */
  readonly ts?: string;
}

export interface JournalVerification {
  readonly eventCount: number;
  /** The last verified hash — an anchor callers may record externally. */
  readonly lastHash: string | undefined;
  /**
   * Tail-truncation verdict (WF-05): 'match' when the journal's tail
   * equals the persisted anchor, 'absent' when no anchor was ever
   * persisted (pre-WF-05 runs, or every anchor write failed), and
   * 'truncated' when the anchor records a tail the journal no longer
   * has — the chain re-verifies after truncation (the algorithm is
   * public), but the mismatch is the evidence.
   */
  readonly anchor: 'match' | 'absent' | 'truncated';
  /** The persisted anchor, when one exists. */
  readonly anchorHash: string | undefined;
}

export function journalPath(projectRoot: string, featureId: string): string {
  return path.join(kitStateRoot(projectRoot), JOURNAL_DIR, `${featureId}.jsonl`);
}

/** The sidecar anchor persisted after each successful append (WF-05). */
export function journalAnchorPath(projectRoot: string, featureId: string): string {
  return path.join(kitStateRoot(projectRoot), JOURNAL_DIR, `${featureId}.anchor.json`);
}

/** Persist seq+hash of the last appended event. Best effort, never throws. */
async function writeAnchor(projectRoot: string, featureId: string, event: JournalEvent): Promise<void> {
  try {
    const tmp = `${journalAnchorPath(projectRoot, featureId)}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ seq: event.seq, hash: event.hash }) + '\n', 'utf8');
    await fs.rename(tmp, journalAnchorPath(projectRoot, featureId));
  } catch {
    // Observability must not block the workflow: an unpersisted anchor
    // merely downgrades --verify's tail check to 'absent'.
  }
}

/** Read the persisted anchor, if any. Best effort, never throws. */
async function readAnchor(
  projectRoot: string,
  featureId: string,
): Promise<{ seq: number; hash: string } | undefined> {
  try {
    const raw = JSON.parse(
      await fs.readFile(journalAnchorPath(projectRoot, featureId), 'utf8'),
    ) as { seq?: unknown; hash?: unknown };
    if (typeof raw.seq === 'number' && typeof raw.hash === 'string') {
      return { seq: raw.seq, hash: raw.hash };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Deterministic serialization: object keys sorted recursively, no
 * whitespace. Identical events serialize identically across kit
 * versions, so a chain verified today still verifies next year.
 */
/** Key-sorted JSON: the one serialization both the journal hash and any other digest rely on. */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(record[k])}`).join(',')}}`;
}

function eventDigest(event: Omit<JournalEvent, 'hash'>): string {
  return createHash('sha256').update(canonicalize(event), 'utf8').digest('hex');
}

const MAX_REDACTION_DEPTH = 12;

function isPlainRecord(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return redactSecrets(value, DEFAULT_REDACTION_POLICY, 'tool-output').redactedText;
  }
  if (value === null || typeof value !== 'object') return value;
  if (!Array.isArray(value) && !isPlainRecord(value)) return value;
  if (depth >= MAX_REDACTION_DEPTH || seen.has(value)) return '[TRUNCATED]';
  seen.add(value);
  if (Array.isArray(value)) {
    const arr = value.map((item) => redactValue(item, depth + 1, seen));
    seen.delete(value);
    return arr;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = redactValue(v, depth + 1, seen);
  seen.delete(value);
  return out;
}

/** Defensively redact every string in the payload (recursively) at the boundary. */
function redactPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return redactValue(payload, 0, new WeakSet()) as Record<string, unknown>;
}

const LOCK_RETRY_MS = 10;
const LOCK_TIMEOUT_MS = 5_000;
const LOCK_STALE_MS = 30_000;

async function tryReclaimStaleLock(lockFile: string): Promise<void> {
  const st = await fs.stat(lockFile).catch(() => null);
  if (st && Date.now() - st.mtimeMs > LOCK_STALE_MS) {
    await fs.unlink(lockFile).catch(() => undefined);
  }
}

async function acquireJournalLock(lockFile: string): Promise<fs.FileHandle> {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (true) {
    try {
      const fh = await fs.open(lockFile, 'wx');
      await fh.writeFile(`${process.pid}:${Date.now()}\n`, 'utf8');
      return fh;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || Date.now() >= deadline) throw err;
      await tryReclaimStaleLock(lockFile);
      await new Promise((r) => setTimeout(r, LOCK_RETRY_MS));
    }
  }
}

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
 * must not block the workflow). Uses an exclusive lockfile to prevent
 * concurrent writers from forking the seq/prevHash chain.
 */
export async function appendJournalEvent(
  projectRoot: string,
  input: JournalAppendInput,
): Promise<Result<JournalEvent>> {
  const file = journalPath(projectRoot, input.featureId);
  const lockFile = `${file}.lock`;
  let lockHandle: fs.FileHandle | undefined;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    lockHandle = await acquireJournalLock(lockFile);
    const res = await writeLockedEvent(file, input);
    if (res.ok) {
      // Persist the tail anchor while still holding the lock, so the
      // anchor and the journal tail can't disagree due to interleaving
      // appends (WF-05). Best effort: a failure never blocks the append.
      await writeAnchor(projectRoot, input.featureId, res.value);
    }
    return res;
  } catch (err) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Journal append failed for ${input.featureId} (${input.kind}): ${String(err)}`,
      ),
    };
  } finally {
    if (lockHandle) {
      await lockHandle.close().catch(() => undefined);
      await fs.unlink(lockFile).catch(() => undefined);
    }
  }
}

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
  let prevHash: string = 'GENESIS';
  let expectedSeq = 0;
  for (const e of events) {
    const violation = (reason: string): Result<never> => ({
      ok: false,
      error: Errors.contractInvalid(
        `Journal chain violation for ${featureId} at seq ${e.seq}: ${reason}`,
      ),
    });
    if (e.seq !== expectedSeq) {
      return violation(`expected seq ${expectedSeq} but found ${e.seq}`);
    }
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
  const anchor = await readAnchor(projectRoot, featureId);
  const lastHash = events[events.length - 1]?.hash;
  const anchorState: JournalVerification['anchor'] =
    anchor === undefined ? 'absent' : anchor.hash === lastHash ? 'match' : 'truncated';
  return {
    ok: true,
    value: { eventCount: events.length, lastHash, anchor: anchorState, anchorHash: anchor?.hash },
  };
}
