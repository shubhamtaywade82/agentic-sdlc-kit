// packages/core/src/tdd/record-chain.ts
//
// WF-01(a): hash-chain each TDD step record in the run state.
//
// The run state decides phases — it is the AUTHORITY (the journal is
// deliberately "never authority") — but it was written as unhashed,
// unsigned JSON: an agent with file-write access (every Tier host)
// could hand-write a plausible Red→Green→Refactor chain and nothing
// would notice (audit WF-01). Each record now carries a digest over
// its canonical serialization, chained to the previous record's hash
// with the same canonical-JSON sha256 the journal uses — so the same
// primitive protects both surfaces, and a forged or reordered chain
// is detectable at load.
//
// Honest limit (same as the journal's): an attacker with write access
// can recompute this chain too — the hashes are unkeyed. What this
// buys is that sloppy tampering (editing a status from 'failed' to
// 'passed', dropping a rejected record, splicing records between
// tasks) no longer passes silently; deliberate full re-chaining is
// caught by the journal reconciliation (WF-01b), which cross-checks
// the state against a chain the state does not control.

import { createHash } from 'node:crypto';
import { canonicalize } from '../workflows/journal.js';
import type { TddStepRecord } from './cycle.js';

/**
 * Digest of one record's content (phase, status, timestamp, evidence,
 * verification, strength) chained to the previous record's hash.
 * 'GENESIS' anchors the first record of a task's chain.
 */
export function recordDigest(record: Omit<TddStepRecord, 'recordHash'>, prevHash: string): string {
  return createHash('sha256').update(canonicalize({ prevHash, record }), 'utf8').digest('hex');
}

/** First link of a task's chain. */
export const RECORD_CHAIN_GENESIS = 'GENESIS';

/**
 * Chain a task's records: returns copies with recordHash filled from
 * the previous record (GENESIS first). Idempotent: existing correct
 * hashes recomputed identically; this is called before every save.
 */
export function chainRecords(records: readonly TddStepRecord[]): TddStepRecord[] {
  let prev = RECORD_CHAIN_GENESIS;
  const out: TddStepRecord[] = [];
  for (const record of records) {
    const { recordHash: _existing, ...content } = record;
    const hash = recordDigest(content, prev);
    out.push({ ...record, recordHash: hash });
    prev = hash;
  }
  return out;
}

export interface RecordChainVerification {
  /**
   * 'chained': every record hash verifies against its content and the
   * previous link. 'unhashed': no record carries a hash (pre-WF-01a
   * state) — treated as legacy, not tampering (see the honest-limit note
   * in the module header). 'broken': at least one hash mismatches or
   * the linkage is wrong.
   */
  readonly status: 'chained' | 'unhashed' | 'broken';
  /** 1-based position of the first broken record, when status is 'broken'. */
  readonly firstBrokenIndex?: number;
}

/**
 * Verify a task's record chain exactly as the journal verifies its
 * events: recompute every hash from content + previous link and
 * compare. A chain that mixes hashed and unhashed records is 'broken' —
 * a partial chain cannot be re-verified and must not pass as either
 * legacy or valid.
 */
export function verifyRecordChain(records: readonly TddStepRecord[]): RecordChainVerification {
  if (records.every((r) => r.recordHash === undefined)) {
    return { status: 'unhashed' };
  }
  if (records.some((r) => r.recordHash === undefined)) {
    const idx = records.findIndex((r) => r.recordHash === undefined);
    return { status: 'broken', firstBrokenIndex: idx === -1 ? undefined : idx + 1 };
  }
  let prev = RECORD_CHAIN_GENESIS;
  for (const [i, record] of records.entries()) {
    const { recordHash, ...content } = record;
    if (recordDigest(content, prev) !== recordHash) {
      return { status: 'broken', firstBrokenIndex: i + 1 };
    }
    prev = recordHash;
  }
  return { status: 'chained' };
}
