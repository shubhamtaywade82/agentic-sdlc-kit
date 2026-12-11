// packages/core/src/recovery/gap.ts
//
// PORT-5 (from the cursor-kit synthesis, ADR-0037): gap/attempt memory
// with stuck detection. loopctl.py kept stable gap IDs, replayed the last
// attempts each turn ("never repeat what was already tried"), treated a
// DIFFERENT failure as progress and an identical one as stuck, escalated
// after 3 turns against the same gap, and named oscillation (A → B → A).
// This module is the kit's equivalent, derived ONLY from the attempt
// records the phase gates already persist.
//
// Security posture (the invariant that shapes every choice here): gap
// identity is built from the kit's OWN structural facts — the phase, the
// failure classification, and the fixed reason text the classification
// table chooses — never from captured command output. Raw output is
// untrusted; a hash over kit-chosen text is safe to quote in an agent's
// instructions, a hash over output is not (it would still be a content
// oracle: an attacker who controls test output could steer it).
//
// What lands where:
//   - gapIdOf / gapHistory / gapVerdictOf — the memory
//   - recovery policy — the STUCK rule: identical gap 3x in a phase
//     withdraws feedback even when the global attempt cap would allow
//     one more, because the attempts are provably circling. Different
//     gaps are progress; the global cap still bounds the total.

import { createHash } from 'node:crypto';
import type { FailureClassification } from '../verification/classification.js';
import type { TddPhase, TddStepRecord } from '../tdd/cycle.js';

/**
 * Identical-gap streak that withdraws feedback (PORT-5). Three attempts
 * against the same gap in one phase means the agent's approaches are
 * provably not moving: each attempt failed the same way. Fixed policy,
 * deliberately equal to the recovery attempt cap so the two rules can
 * only agree or tighten, never disagree.
 */
export const STUCK_GAP_ATTEMPTS = 3;

/** The last three trailing gaps — the window oscillation is detected in. */
const OSCILLATION_WINDOW = 3;

/**
 * Stable identity of a failure gap: sha256 over phase | classification
 * | reason. All three are kit-chosen structural facts (the reason text
 * comes from the classification table, not from command output), so the
 * id is content-stable and prompt-safe to quote. Two failed attempts
 * share an id iff they failed the same way in the same phase.
 */
export function gapIdOf(
  phase: TddPhase,
  classification: FailureClassification,
  reason: string,
): string {
  return createHash('sha256')
    .update(`${phase}|${classification}|${reason}`)
    .digest('hex');
}

/** A gap id a human can read back in a prompt: the first 12 hex chars. */
export function gapCode(gapId: string): string {
  return gapId.slice(0, 12);
}

/** The gap of a recorded attempt, or null when the record predates schema v2 (no classification). */
export function gapOfRecord(record: TddStepRecord): string | null {
  if (record.verification === undefined || record.verification === null) return null;
  const { classification } = record.verification;
  if (classification === null) return null;
  return gapIdOf(record.phase, classification, record.verification.reason);
}

export interface GapMemory {
  /** Gap ids of the phase's failed attempts, oldest first (pre-v2 attempts are skipped). */
  readonly history: readonly string[];
  /** The most recent attempt's gap. */
  readonly current: string | null;
  /**
   * The verdict over the history:
   * - 'first'      — the current gap appears exactly once;
   * - 'progress'   — the current gap differs from the previous attempt's;
   * - 'stuck'      — the current gap repeats consecutively;
   * - 'oscillating' — the last three gaps alternate A → B → A.
   */
  readonly verdict: 'first' | 'progress' | 'stuck' | 'oscillating';
  /** Consecutive attempts against the current gap (0 when no gap is known). */
  readonly currentStreak: number;
  /** True when the identical-gap streak reached STUCK_GAP_ATTEMPTS. */
  readonly stuck: boolean;
}

/**
 * Derive the gap memory of a phase from its failed attempts. Records
 * without a classification (pre-v2) have no honest gap identity: they
 * are skipped, never guessed into a bucket.
 */
export function gapMemoryOf(failures: readonly TddStepRecord[]): GapMemory {
  const gaps: string[] = [];
  for (const record of failures) {
    const gap = gapOfRecord(record);
    if (gap !== null) gaps.push(gap);
  }
  const current = gaps.length > 0 ? gaps[gaps.length - 1]! : null;

  if (current === null) {
    return { history: [], current: null, verdict: 'first', currentStreak: 0, stuck: false };
  }

  // Consecutive streak against the current gap, walking back.
  let streak = 1;
  for (let i = gaps.length - 2; i >= 0; i--) {
    if (gaps[i] !== current) break;
    streak++;
  }

  const n = gaps.length;
  const last = n >= 1 ? gaps[n - 1]! : null;
  const prev = n >= 2 ? gaps[n - 2]! : null;
  const beforePrev = n >= 3 ? gaps[n - 3]! : null;

  let verdict: GapMemory['verdict'];
  if (n >= OSCILLATION_WINDOW && last !== null && prev !== null && beforePrev !== null) {
    if (last === beforePrev && last !== prev) {
      verdict = 'oscillating';
    } else if (last === prev) {
      verdict = 'stuck';
    } else if (last !== prev) {
      verdict = 'progress';
    } else {
      verdict = 'first';
    }
  } else if (n >= 2 && last !== null && prev !== null) {
    verdict = last === prev ? 'stuck' : 'progress';
  } else {
    verdict = 'first';
  }

  return {
    history: gaps,
    current,
    verdict,
    currentStreak: streak,
    stuck: streak >= STUCK_GAP_ATTEMPTS,
  };
}
