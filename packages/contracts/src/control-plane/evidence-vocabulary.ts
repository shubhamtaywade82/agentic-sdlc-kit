// packages/contracts/src/control-plane/evidence-vocabulary.ts
//
// The host evidence-gate vocabulary: verdicts, recorded check runs, freshness
// inputs and strength-verdict shapes. The Kit owns evidence verdicts (CD-02,
// ENF-05); a host such as agentic-mods evidence-gate only records runs and maps
// the verdict to its response. Published on its own subpath,
// @agentic-sdlc-kit/contracts/evidence, so the evidence engine can be bundled
// into an installed hook without zod or the rest of the contracts root.
//
// Invariant: this module has no runtime imports.

export const EVIDENCE_VERDICTS = ['PASS', 'FAIL', 'STALE', 'UNKNOWN'] as const;
export type EvidenceVerdict = (typeof EVIDENCE_VERDICTS)[number];

export type EvidenceCheckSource = 'run' | 'observed';

/**
 * One recorded run of a check. `source` is `run` only when the host executed
 * the configured argv itself and read its exit code. Observed tool output
 * never carries an exit code here.
 */
export interface EvidenceCheckRecord<TCheck extends string = string> {
  readonly check: TCheck;
  readonly argv: readonly string[];
  readonly exitCode: number | null;
  readonly fingerprint: string | null;
  readonly ranAt: number;
  readonly durationMs: number;
  readonly source: EvidenceCheckSource;
}

export interface EvidenceCheckStatus<TCheck extends string = string> {
  readonly check: TCheck;
  readonly verdict: EvidenceVerdict;
  readonly reason: string;
  readonly record: EvidenceCheckRecord<TCheck> | null;
}

export interface EvidenceFreshnessInput<TCheck extends string = string> {
  readonly required: readonly TCheck[];
  readonly latest: ReadonlyMap<TCheck, EvidenceCheckRecord<TCheck>>;
  readonly currentFingerprint: string | null;
  readonly nowMs: number;
  readonly maxAgeMs: number;
}

/** The test-strength verdict for a git gate. */
export interface StrengthVerdict {
  readonly verdict: EvidenceVerdict;
  readonly score: number | null;
  readonly threshold: number | null;
  readonly tool: string | null;
  readonly reason: string;
}

/** What a git gate knows about the latest strength run. */
export interface StrengthFreshnessInput {
  /** The stored verdict, or null when no strength run has been recorded. */
  readonly verdict: StrengthVerdict | null;
  /** When the run started, and the repository fingerprint taken before it started. */
  readonly ranAt: number | null;
  readonly fingerprint: string | null;
  /** The repository now. Null when git cannot answer. */
  readonly currentFingerprint: string | null;
  readonly nowMs: number;
  readonly maxAgeMs: number;
}

export interface StrengthFreshnessResult {
  readonly verdict: EvidenceVerdict;
  readonly reason: string;
}
