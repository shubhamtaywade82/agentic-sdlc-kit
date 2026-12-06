// packages/core/src/learning/bench-delta.ts
//
// Derives the graduation evidence for a candidate rule (issue #47, ADR-0030) from two bench reports of
// the same suite: one run without the candidate, one with it. Only the hold-out split counts. The
// evaluation refuses whenever the evidence cannot support a comparison, so a missing or noisy measure
// never reads as a pass.

import { createHash } from 'node:crypto';
import type { BenchDelta, BenchReport, BenchSummary } from '@agentic-sdlc-kit/contracts';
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

const refuse = (refusal: BenchDeltaRefusal): BenchDeltaResult => ({ ok: false, refusal });

function scoredRuns(summary: BenchSummary): number {
  return summary.successes + summary.agentFailures;
}

/** The two hold-out success rates, or null when either side has no scored run. */
function holdoutRates(
  baseline: BenchSummary,
  candidate: BenchSummary,
): { baseline: number; candidate: number } | null {
  if (baseline.successRate === null || candidate.successRate === null) return null;
  return { baseline: baseline.successRate, candidate: candidate.successRate };
}

/** Percent change of the median duration. Infrastructure-error runs are excluded upstream. */
function durationChangePct(baseline: BenchSummary, candidate: BenchSummary): number | null {
  const before = baseline.medianDurationMs;
  const after = candidate.medianDurationMs;
  if (before === null || after === null || before <= 0) return null;
  return ((after - before) / before) * 100;
}

function digestOfReport(report: BenchReport): string {
  return createHash('sha256').update(canonicalize(report), 'utf8').digest('hex');
}

/**
 * The hold-out delta between a baseline and a candidate report of one suite, or the reason the
 * comparison is refused. Fail-closed: every missing measure is a refusal, never a zero.
 */
export function benchDeltaFromReports(input: BenchDeltaInput): BenchDeltaResult {
  const { baseline, candidate } = input;
  if (
    baseline.suite.name !== candidate.suite.name ||
    baseline.suite.version !== candidate.suite.version
  ) {
    return refuse('suite_mismatch');
  }
  const rates = holdoutRates(baseline.holdout, candidate.holdout);
  if (rates === null) return refuse('no_measurable_holdout');
  if (
    scoredRuns(baseline.holdout) < input.minHoldoutRuns ||
    scoredRuns(candidate.holdout) < input.minHoldoutRuns
  ) {
    return refuse('too_few_holdout_runs');
  }
  const costPct = durationChangePct(baseline.holdout, candidate.holdout);
  if (costPct === null) return refuse('no_duration_baseline');
  return {
    ok: true,
    delta: {
      suiteName: candidate.suite.name,
      suiteVersion: candidate.suite.version,
      split: 'holdout',
      baselineSuccessRate: rates.baseline,
      candidateSuccessRate: rates.candidate,
      successDelta: rates.candidate - rates.baseline,
      costDeltaPct: costPct,
      holdoutRuns: scoredRuns(candidate.holdout),
      reportDigest: digestOfReport(candidate),
      evaluatedAt: input.evaluatedAt.toISOString(),
    },
  };
}
