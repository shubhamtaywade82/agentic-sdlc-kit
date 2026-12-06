// packages/core/src/learning/bench-delta.ts
//
// Derives the graduation evidence for a candidate rule (issue #47, ADR-0030) from two bench reports of the
// same suite: one run without the candidate, one with it. Only the hold-out split counts. The delta carries a
// 95% interval, because a point estimate on a few runs cannot separate a gain from noise. The evaluation
// refuses whenever the evidence cannot support a comparison, so a missing or noisy measure never reads as a
// pass.

import { createHash } from 'node:crypto';
import type { BenchDelta, BenchReport, BenchSummary } from '@agentic-sdlc-kit/contracts';
import { wilson95 } from '../bench/score.js';
import { canonicalize } from '../workflows/journal.js';

export type BenchDeltaRefusal =
  'suite_mismatch' | 'no_measurable_holdout' | 'too_few_holdout_runs' | 'no_duration_baseline';

export type BenchDeltaResult =
  | { readonly ok: true; readonly delta: BenchDelta }
  | { readonly ok: false; readonly refusal: BenchDeltaRefusal };

export interface BenchDeltaInput {
  readonly baseline: BenchReport;
  readonly candidate: BenchReport;
  /** Scored runs each side must have on the hold-out split. */
  readonly minHoldoutRuns: number;
  readonly evaluatedAt: Date;
}

/** One side of the comparison: its success rate and the 95% Wilson interval around it. */
interface Side {
  readonly rate: number;
  readonly low: number;
  readonly high: number;
}

const refuse = (refusal: BenchDeltaRefusal): BenchDeltaResult => ({ ok: false, refusal });

const clamp = (x: number): number => Math.min(1, Math.max(-1, x));

function scoredRuns(summary: BenchSummary): number {
  return summary.successes + summary.agentFailures;
}

/** The side's rate and interval, or null when the side has no scored run to measure. */
function sideOf(summary: BenchSummary): Side | null {
  const interval = wilson95(summary.successes, scoredRuns(summary));
  if (summary.successRate === null || interval === null) return null;
  return { rate: summary.successRate, low: interval.low, high: interval.high };
}

/** Percent change of the median duration. Infrastructure-error runs are excluded upstream. */
function durationChangePct(baseline: BenchSummary, candidate: BenchSummary): number | null {
  const before = baseline.medianDurationMs;
  const after = candidate.medianDurationMs;
  if (before === null || after === null || before <= 0) return null;
  return ((after - before) / before) * 100;
}

/**
 * Newcombe's method 10: a 95% interval for candidate minus baseline, built from the two Wilson intervals.
 * It stays honest on small samples, where a normal approximation to the difference would not.
 */
function successDeltaInterval(candidate: Side, baseline: Side): { lower: number; upper: number } {
  const d = candidate.rate - baseline.rate;
  const lowerGap = Math.hypot(candidate.rate - candidate.low, baseline.high - baseline.rate);
  const upperGap = Math.hypot(candidate.high - candidate.rate, baseline.rate - baseline.low);
  return { lower: clamp(d - lowerGap), upper: clamp(d + upperGap) };
}

function digestOfReport(report: BenchReport): string {
  return createHash('sha256').update(canonicalize(report), 'utf8').digest('hex');
}

function measuredDelta(input: BenchDeltaInput, base: Side, cand: Side, costPct: number): BenchDelta {
  const { lower, upper } = successDeltaInterval(cand, base);
  return {
    suiteName: input.candidate.suite.name,
    suiteVersion: input.candidate.suite.version,
    split: 'holdout',
    baselineSuccessRate: base.rate,
    candidateSuccessRate: cand.rate,
    successDelta: cand.rate - base.rate,
    successDeltaLowerBound: lower,
    successDeltaUpperBound: upper,
    costDeltaPct: costPct,
    holdoutRuns: scoredRuns(input.candidate.holdout),
    reportDigest: digestOfReport(input.candidate),
    evaluatedAt: input.evaluatedAt.toISOString(),
  };
}

/**
 * The hold-out delta between a baseline and a candidate report of one suite, or the reason the comparison
 * is refused. Fail-closed: every missing measure is a refusal, never a zero.
 */
export function benchDeltaFromReports(input: BenchDeltaInput): BenchDeltaResult {
  const { baseline, candidate } = input;
  if (baseline.suite.name !== candidate.suite.name || baseline.suite.version !== candidate.suite.version) {
    return refuse('suite_mismatch');
  }
  const base = sideOf(baseline.holdout);
  const cand = sideOf(candidate.holdout);
  if (base === null || cand === null) return refuse('no_measurable_holdout');
  if (
    scoredRuns(baseline.holdout) < input.minHoldoutRuns ||
    scoredRuns(candidate.holdout) < input.minHoldoutRuns
  ) {
    return refuse('too_few_holdout_runs');
  }
  const costPct = durationChangePct(baseline.holdout, candidate.holdout);
  if (costPct === null) return refuse('no_duration_baseline');
  return { ok: true, delta: measuredDelta(input, base, cand, costPct) };
}
