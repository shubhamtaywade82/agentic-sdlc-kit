// packages/core/src/verification/stop-gate/types.ts
//
// Stop-gate contract types and constants (ADR-0034). Declarations only.

/** Feedback budget: the last slice of the failures, never a firehose. */
export const STOP_GATE_FEEDBACK_CAP = 1500;

/** Categories the gate runs by default; build is opt-in (`stopGate.build`). */
export const STOP_GATE_CATEGORIES = ['test', 'lint', 'typecheck'] as const;
export type StopGateCategory = (typeof STOP_GATE_CATEGORIES)[number] | 'build';

/** Attempts on an unchanged tree or an identical failure before the gate asks for a human. */
export const STOP_GATE_MAX_ATTEMPTS = 3;

import type { CheckpointProof } from '@agentic-sdlc-kit/contracts';

export interface StopGateRecord {
  readonly schemaVersion: 1;
  /** The fingerprint this attempt ran against (null when git was unavailable). */
  readonly fingerprint: string | null;
  /** Checkpoint proof supporting this attempt, if any. Verification input only. */
  readonly checkpointProof?: CheckpointProof;
  /** SHA-256 over the concatenated per-check output digests of THIS attempt. */
  readonly outputDigest: string;
  /** When the attempt ran (ISO timestamp). */
  readonly at: string;
  /** Attempts in a row on this tree or with this failure, this one included. */
  readonly attempts: number;
  /** Whether this attempt's checks all passed. */
  readonly passed: boolean;
}

export type StopGateProgress = 'first' | 'progress' | 'stuck' | 'regressed';

export interface StopGateCheckResult {
  readonly category: StopGateCategory;
  readonly command: readonly string[];
  readonly exitCode: number | null;
  /** Bounded combined output. */
  readonly output: string;
  readonly passed: boolean;
  /** SHA-256 of the bounded output — the progress digest unit. */
  readonly digest: string;
}

export interface StopGateOutcome {
  /**
   * 'skipped' when the fingerprint is unchanged (nothing to say).
   * 'preexisting' when every failing category already failed on the tree the
   * session started on (ADR-0052): reported, never a reason to block.
   */
  readonly verdict: 'passed' | 'failed' | 'skipped' | 'preexisting';
  /** True when the tree+commands state differs from the last recorded attempt. */
  readonly changed: boolean;
  /** The fingerprint this attempt ran against; null when git was unavailable. */
  readonly fingerprint: string | null;
  readonly checks: readonly StopGateCheckResult[];
  /** 'stuck' after an identical failure; 'regressed' after a pass then fail. */
  readonly progress: StopGateProgress | null;
  /** Attempts in a row on this tree or with this failure, this attempt included. */
  readonly attempts: number;
  /** The feedback message for the model (empty when verdict is 'skipped'). */
  readonly feedback: string;
}
