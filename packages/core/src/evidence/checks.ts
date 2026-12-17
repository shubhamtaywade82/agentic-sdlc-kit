// packages/core/src/evidence/checks.ts
//
// The Kit owns evidence freshness and verdict rollup (CD-02, ENF-05). A host
// only records what it ran and what git says the repository is; these pure
// rules decide whether that evidence is current, failed, stale or unknown.
// Missing facts fail closed: no record, observed output and an unreadable
// repository never count as PASS.

// Only the dependency-free vocabulary subpath, never the contracts root: the
// lightweight entry (entry.ts) must not load zod. light-entry.test.ts pins it.
import type {
  EvidenceCheckRecord,
  EvidenceCheckStatus,
  EvidenceFreshnessInput,
  EvidenceVerdict,
} from '@agentic-sdlc-kit/contracts/evidence';

const RANKED: readonly EvidenceVerdict[] = ['PASS', 'STALE', 'UNKNOWN', 'FAIL'];

const RANK: Readonly<Record<EvidenceVerdict, number>> = {
  PASS: 0,
  STALE: 1,
  UNKNOWN: 2,
  FAIL: 3,
};

type Freshness = {
  readonly currentFingerprint: string | null;
  readonly nowMs: number;
  readonly maxAgeMs: number;
};

function statusOf<TCheck extends string>(
  check: TCheck,
  record: EvidenceCheckRecord<TCheck> | null,
  freshness: Freshness,
): EvidenceCheckStatus<TCheck> {
  if (record === null) {
    return { check, verdict: 'UNKNOWN', reason: 'not run', record };
  }
  if (record.source !== 'run') {
    return { check, verdict: 'UNKNOWN', reason: 'observed only; never a pass', record };
  }
  if (record.exitCode === null) {
    return { check, verdict: 'UNKNOWN', reason: 'exit code unavailable', record };
  }
  if (record.exitCode !== 0) {
    return { check, verdict: 'FAIL', reason: `exit ${record.exitCode}`, record };
  }
  if (freshness.currentFingerprint === null) {
    return { check, verdict: 'UNKNOWN', reason: 'repository state unreadable', record };
  }
  if (record.fingerprint !== freshness.currentFingerprint) {
    return { check, verdict: 'STALE', reason: 'files changed after the run', record };
  }
  if (freshness.nowMs - record.ranAt > freshness.maxAgeMs) {
    return { check, verdict: 'STALE', reason: 'older than the configured age', record };
  }
  return { check, verdict: 'PASS', reason: 'current', record };
}

/**
 * Turns the latest records into verdicts. Rules, in order:
 *  - no record              -> UNKNOWN (not run)
 *  - observed, no run       -> UNKNOWN (tool output cannot prove a pass)
 *  - no exit code           -> UNKNOWN
 *  - non-zero exit code     -> FAIL
 *  - no current fingerprint -> UNKNOWN (repository state unreadable)
 *  - fingerprint differs    -> STALE (files changed after the run)
 *  - older than max age     -> STALE
 *  - otherwise              -> PASS
 */
export function evaluateEvidenceChecks<TCheck extends string>(
  input: EvidenceFreshnessInput<TCheck>,
): EvidenceCheckStatus<TCheck>[] {
  const freshness: Freshness = {
    currentFingerprint: input.currentFingerprint,
    nowMs: input.nowMs,
    maxAgeMs: input.maxAgeMs,
  };
  return input.required.map((check) => statusOf(check, input.latest.get(check) ?? null, freshness));
}

/** The worst verdict of a set. An empty set or an unknown value is UNKNOWN. */
export function worstEvidenceVerdict(verdicts: readonly EvidenceVerdict[]): EvidenceVerdict {
  if (verdicts.length === 0) return 'UNKNOWN';
  let worst = 0;
  for (const verdict of verdicts) {
    worst = Math.max(worst, RANK[verdict] ?? RANK.UNKNOWN);
  }
  return RANKED[worst] ?? 'UNKNOWN';
}

export function overallEvidenceVerdict(
  statuses: ReadonlyArray<{ readonly verdict: EvidenceVerdict }>,
): EvidenceVerdict {
  return worstEvidenceVerdict(statuses.map((status) => status.verdict));
}
