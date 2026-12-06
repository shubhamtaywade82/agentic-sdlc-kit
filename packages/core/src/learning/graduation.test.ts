// The graduation gate (issue #47, ADR-0030): hold-out deltas, fail-closed transitions, candidate
// expiry, and the lifecycle state distillation starts from.
import { describe, expect, it } from 'vitest';
import {
  type BenchDelta,
  type BenchOutcome,
  type BenchReport,
  type BenchRun,
  type EngineeringMemoryEntry,
  type GraduationPolicy,
  type LearningEvent,
} from '@agentic-sdlc-kit/contracts';
import { benchDeltaFromReports } from './bench-delta.js';
import { DEFAULT_GRADUATION_POLICY, applyBenchDelta, expireUnevaluated } from './graduation.js';
import { distillCandidates, CANDIDATE_TTL_DAYS, MIN_RECURRING_RUNS } from './candidates.js';
import { summarise } from '../bench/score.js';

const EVALUATED_AT = new Date('2026-12-06T00:00:00.000Z');
const POLICY: GraduationPolicy = { ...DEFAULT_GRADUATION_POLICY };

/** Hold-out runs with the given outcomes and a uniform duration. */
function holdout(outcomes: BenchOutcome[], durationMs = 1000): BenchRun[] {
  return outcomes.map((outcome, i) => ({
    task: `holdout-${i}`,
    split: 'holdout',
    outcome,
    durationMs,
    reason: 'fixture',
  }));
}

/** `successes` successes and `failures` agent failures on the hold-out split. */
const rate = (successes: number, failures: number, durationMs = 1000): BenchRun[] =>
  holdout(
    [
      ...Array<BenchOutcome>(successes).fill('success'),
      ...Array<BenchOutcome>(failures).fill('agent_failed'),
    ],
    durationMs,
  );

function reportOf(runs: BenchRun[], version = '1.0.0'): BenchReport {
  return {
    schemaVersion: 1,
    suite: { name: 'fixture-suite', version },
    generatedAt: '2026-12-06T00:00:00.000Z',
    runs,
    tune: summarise(runs.filter((r) => r.split === 'tune')),
    holdout: summarise(runs.filter((r) => r.split === 'holdout')),
  };
}

/** A baseline at 50% and a candidate at 70%, the candidate 5% slower. A +20 point delta. */
function improvingPair(): { baseline: BenchReport; candidate: BenchReport } {
  return {
    baseline: reportOf(rate(5, 5, 1000)),
    candidate: reportOf(rate(7, 3, 1050)),
  };
}

/** The same 20-point gain measured on 200 hold-out runs a side, enough for the interval to clear zero. */
function largePair(): { baseline: BenchReport; candidate: BenchReport } {
  return {
    baseline: reportOf(rate(100, 100, 1000)),
    candidate: reportOf(rate(140, 60, 1050)),
  };
}

function deltaOf(baseline: BenchReport, candidate: BenchReport, minHoldoutRuns = 10): BenchDelta {
  const result = benchDeltaFromReports({
    baseline,
    candidate,
    minHoldoutRuns,
    evaluatedAt: EVALUATED_AT,
  });
  if (!result.ok) throw new Error(`fixture delta refused: ${result.refusal}`);
  return result.delta;
}

/** A delta with a chosen success change and cost change, for exercising the gate directly. */
function syntheticDelta(
  successDelta: number,
  costDeltaPct = 0,
  evaluatedAt = EVALUATED_AT,
  halfWidth = 0.05,
): BenchDelta {
  return {
    suiteName: 'fixture-suite',
    suiteVersion: '1.0.0',
    split: 'holdout',
    baselineSuccessRate: 0.5,
    candidateSuccessRate: 0.5 + successDelta,
    successDelta,
    successDeltaLowerBound: successDelta - halfWidth,
    successDeltaUpperBound: successDelta + halfWidth,
    costDeltaPct,
    holdoutRuns: 10,
    reportDigest: 'a'.repeat(64),
    evaluatedAt: evaluatedAt.toISOString(),
  };
}

function candidate(overrides: Partial<EngineeringMemoryEntry> = {}): EngineeringMemoryEntry {
  return {
    schemaVersion: 1,
    id: 'candidate-rule-violation-arch-core-001',
    level: 'semantic',
    scope: 'project',
    scopeId: 'project',
    title: 'ARCH-CORE-001 recurs across 3 runs',
    content: 'fixture',
    source: { episodeIds: [], derivation: 'automatic' },
    confidence: 0.7,
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-31T00:00:00.000Z',
    tags: ['candidate', 'status:proposed'],
    lifecycle: { state: 'candidate', consecutiveRegressions: 0 },
    ...overrides,
  };
}

const graduatedEntry = (): EngineeringMemoryEntry =>
  candidate({
    lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: syntheticDelta(0.2) },
  });

const suspectEntry = (regressions = 1): EngineeringMemoryEntry =>
  candidate({
    lifecycle: {
      state: 'suspect',
      consecutiveRegressions: regressions,
      delta: syntheticDelta(-0.1),
    },
  });

function expectOk(result: ReturnType<typeof applyBenchDelta>) {
  if (!result.ok) throw new Error(`expected a transition, got refusal ${result.refusal}`);
  return result;
}

describe('benchDeltaFromReports: the evidence a graduation rests on', () => {
  it('measures the hold-out success change and the median duration change', () => {
    const { baseline, candidate: cand } = improvingPair();
    const delta = deltaOf(baseline, cand);
    expect(delta.split).toBe('holdout');
    expect(delta.baselineSuccessRate).toBeCloseTo(0.5);
    expect(delta.candidateSuccessRate).toBeCloseTo(0.7);
    expect(delta.successDelta).toBeCloseTo(0.2);
    expect(delta.costDeltaPct).toBeCloseTo(5);
    expect(delta.holdoutRuns).toBe(10);
    expect(delta.reportDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('reports a 95% interval, so a gain on few runs reads as noise and a gain on many does not', () => {
    const small = deltaOf(improvingPair().baseline, improvingPair().candidate);
    const pair = largePair();
    const large = deltaOf(pair.baseline, pair.candidate);
    expect(small.successDeltaLowerBound).toBeLessThan(0);
    expect(large.successDeltaLowerBound).toBeGreaterThan(0);
    expect(large.successDeltaLowerBound).toBeLessThanOrEqual(large.successDelta);
    expect(large.successDelta).toBeLessThanOrEqual(large.successDeltaUpperBound);
  });

  it('ignores tune-split runs, which found the candidate and so cannot validate it', () => {
    const { baseline } = improvingPair();
    const tuneFailures: BenchRun[] = Array.from({ length: 20 }, (_, i) => ({
      task: `tune-${i}`,
      split: 'tune' as const,
      outcome: 'agent_failed' as const,
      durationMs: 1000,
      reason: 'fixture',
    }));
    const withTune = reportOf([...rate(7, 3, 1050), ...tuneFailures]);
    expect(deltaOf(baseline, withTune).successDelta).toBeCloseTo(0.2);
  });

  it('excludes infrastructure errors from the rate, so a broken run does not count as a failure', () => {
    const { baseline } = improvingPair();
    const infra = holdout(['infra_error', 'infra_error', 'infra_error', 'infra_error'], 1050);
    const cand = reportOf([...rate(7, 3, 1050), ...infra]);
    const delta = deltaOf(baseline, cand);
    expect(delta.candidateSuccessRate).toBeCloseTo(0.7);
    expect(delta.holdoutRuns).toBe(10);
  });

  it('refuses to compare reports of different suite versions', () => {
    const result = benchDeltaFromReports({
      baseline: reportOf(rate(5, 5), '1.0.0'),
      candidate: reportOf(rate(7, 3), '1.1.0'),
      minHoldoutRuns: 10,
      evaluatedAt: EVALUATED_AT,
    });
    expect(result).toEqual({ ok: false, refusal: 'suite_mismatch' });
  });

  it('refuses when a side has no scored hold-out run, rather than reading the rate as zero', () => {
    const allInfra = reportOf(holdout(Array<BenchOutcome>(10).fill('infra_error')));
    const result = benchDeltaFromReports({
      baseline: reportOf(rate(5, 5)),
      candidate: allInfra,
      minHoldoutRuns: 10,
      evaluatedAt: EVALUATED_AT,
    });
    expect(result).toEqual({ ok: false, refusal: 'no_measurable_holdout' });
  });

  it('refuses a comparison on too few scored hold-out runs', () => {
    const result = benchDeltaFromReports({
      baseline: reportOf(rate(2, 2)),
      candidate: reportOf(rate(3, 1)),
      minHoldoutRuns: 10,
      evaluatedAt: EVALUATED_AT,
    });
    expect(result).toEqual({ ok: false, refusal: 'too_few_holdout_runs' });
  });

  it('refuses when the baseline has no duration to measure cost against', () => {
    const result = benchDeltaFromReports({
      baseline: reportOf(rate(5, 5, 0)),
      candidate: reportOf(rate(7, 3, 1000)),
      minHoldoutRuns: 10,
      evaluatedAt: EVALUATED_AT,
    });
    expect(result).toEqual({ ok: false, refusal: 'no_duration_baseline' });
  });

  it('gives the same digest for the same report, and a different one once a run changes', () => {
    const cand = reportOf(rate(7, 3, 1050));
    expect(deltaOf(reportOf(rate(5, 5)), cand).reportDigest).toBe(
      deltaOf(reportOf(rate(5, 5)), reportOf(rate(7, 3, 1050))).reportDigest,
    );
    const changed = reportOf(rate(7, 3, 1051));
    expect(deltaOf(reportOf(rate(5, 5)), changed).reportDigest).not.toBe(
      deltaOf(reportOf(rate(5, 5)), cand).reportDigest,
    );
  });
});

describe('applyBenchDelta: a candidate graduates only on a delta that clears the policy', () => {
  it('graduates on a clearing delta, records the evidence, and stops the candidate expiry', () => {
    const { baseline, candidate: cand } = largePair();
    const result = expectOk(applyBenchDelta(candidate(), deltaOf(baseline, cand), POLICY));
    expect(result.transition).toEqual({ from: 'candidate', to: 'graduated', reason: 'graduated' });
    expect(result.entry.lifecycle?.state).toBe('graduated');
    expect(result.entry.lifecycle?.delta?.successDelta).toBeCloseTo(0.2);
    expect(result.entry.lastValidatedAt).toBe(EVALUATED_AT.toISOString());
    expect(result.entry.expiresAt).toBeUndefined();
  });

  it('refuses a tie under the default policy: its interval reaches below zero', () => {
    const result = expectOk(applyBenchDelta(candidate(), syntheticDelta(0), POLICY));
    expect(result.transition).toEqual({
      from: 'candidate',
      to: 'candidate',
      reason: 'delta_not_significant',
    });
  });

  it('keeps a positive delta whose interval reaches below the minimum as a candidate', () => {
    const noisy = syntheticDelta(0.05, 0, EVALUATED_AT, 0.1);
    const result = expectOk(applyBenchDelta(candidate(), noisy, POLICY));
    expect(result.transition.reason).toBe('delta_not_significant');
    expect(result.entry.lifecycle?.state).toBe('candidate');
  });

  it('graduates a positive delta whose whole interval clears the minimum', () => {
    const result = expectOk(applyBenchDelta(candidate(), syntheticDelta(0.2), POLICY));
    expect(result.transition.to).toBe('graduated');
  });

  it('keeps a candidate with a negative delta, recording the evaluation as the reason', () => {
    const result = expectOk(applyBenchDelta(candidate(), syntheticDelta(-0.05), POLICY));
    expect(result.transition).toEqual({
      from: 'candidate',
      to: 'candidate',
      reason: 'delta_below_minimum',
    });
    expect(result.entry.lifecycle?.state).toBe('candidate');
    expect(result.entry.lifecycle?.delta?.successDelta).toBeCloseTo(-0.05);
  });

  it('keeps a candidate whose cost is over budget, even when its success delta is positive', () => {
    const result = expectOk(applyBenchDelta(candidate(), syntheticDelta(0.2, 12), POLICY));
    expect(result.transition.reason).toBe('cost_over_budget');
    expect(result.entry.lifecycle?.state).toBe('candidate');
  });

  it('applies a stricter minimum from the policy', () => {
    const strict: GraduationPolicy = { ...POLICY, minDelta: 0.1 };
    expect(
      expectOk(applyBenchDelta(candidate(), syntheticDelta(0.05), strict)).transition.reason,
    ).toBe('delta_below_minimum');
  });
});

describe('applyBenchDelta: a graduated rule is re-judged, and retired after sustained regression', () => {
  it('a regression moves a graduated rule to suspect, not straight to retired', () => {
    const result = expectOk(applyBenchDelta(graduatedEntry(), syntheticDelta(-0.1), POLICY));
    expect(result.transition).toEqual({ from: 'graduated', to: 'suspect', reason: 'regressed' });
    expect(result.entry.lifecycle?.consecutiveRegressions).toBe(1);
  });

  it('a second consecutive regression retires the rule under the default policy', () => {
    const result = expectOk(applyBenchDelta(suspectEntry(1), syntheticDelta(-0.1), POLICY));
    expect(result.transition).toEqual({
      from: 'suspect',
      to: 'retired',
      reason: 'retired_after_regressions',
    });
    expect(result.entry.lifecycle?.consecutiveRegressions).toBe(2);
  });

  it('a stricter retirement threshold needs more consecutive regressions', () => {
    const three: GraduationPolicy = { ...POLICY, retireAfterRegressions: 3 };
    const once = expectOk(applyBenchDelta(suspectEntry(1), syntheticDelta(-0.1), three));
    expect(once.transition.to).toBe('suspect');
    const twice = expectOk(applyBenchDelta(suspectEntry(2), syntheticDelta(-0.1), three));
    expect(twice.transition.to).toBe('retired');
  });

  it('a non-regressing delta recovers a suspect rule and resets its count', () => {
    const result = expectOk(applyBenchDelta(suspectEntry(1), syntheticDelta(0.1), POLICY));
    expect(result.transition).toEqual({ from: 'suspect', to: 'graduated', reason: 'recovered' });
    expect(result.entry.lifecycle?.consecutiveRegressions).toBe(0);
  });

  it('keeps a suspect rule suspect when its recovery is not significant, and leaves its count alone', () => {
    const noisy = syntheticDelta(0.05, 0, EVALUATED_AT, 0.1);
    const result = expectOk(applyBenchDelta(suspectEntry(1), noisy, POLICY));
    expect(result.transition).toEqual({
      from: 'suspect',
      to: 'suspect',
      reason: 'recovery_not_significant',
    });
    expect(result.entry.lifecycle?.consecutiveRegressions).toBe(1);
  });

  it('a graduated rule that still holds stays graduated and takes the newer evidence', () => {
    const result = expectOk(applyBenchDelta(graduatedEntry(), syntheticDelta(0.3), POLICY));
    expect(result.transition).toEqual({
      from: 'graduated',
      to: 'graduated',
      reason: 'still_validated',
    });
    expect(result.entry.lifecycle?.delta?.successDelta).toBeCloseTo(0.3);
  });

  it('retired is terminal: a retired rule refuses every further delta', () => {
    const retired = candidate({
      lifecycle: { state: 'retired', consecutiveRegressions: 2, delta: syntheticDelta(-0.1) },
    });
    expect(applyBenchDelta(retired, syntheticDelta(0.9), POLICY)).toEqual({
      ok: false,
      refusal: 'retired_is_terminal',
    });
  });
});

describe('expireUnevaluated: candidates that were never measured do not pile up', () => {
  const after = (days: number) =>
    new Date(Date.parse('2026-12-01T00:00:00.000Z') + days * 24 * 3600 * 1000);

  it('retires an unevaluated candidate once its expiry has passed', () => {
    const result = expectOk(expireUnevaluated(candidate(), new Date('2027-01-01T00:00:00.000Z')));
    expect(result.transition).toEqual({
      from: 'candidate',
      to: 'retired',
      reason: 'expired_unevaluated',
    });
  });

  it('leaves an unevaluated candidate alone before its expiry', () => {
    const result = expectOk(expireUnevaluated(candidate(), after(5)));
    expect(result.transition.reason).toBe('not_yet_expired');
    expect(result.entry.lifecycle?.state).toBe('candidate');
  });

  it('leaves a candidate that has a recorded delta, even past expiry: it was measured', () => {
    const measured = candidate({
      lifecycle: { state: 'candidate', consecutiveRegressions: 0, delta: syntheticDelta(-0.05) },
    });
    const result = expectOk(expireUnevaluated(measured, new Date('2027-06-01T00:00:00.000Z')));
    expect(result.transition.reason).toBe('not_expirable');
    expect(result.entry.lifecycle?.state).toBe('candidate');
  });

  it('never expires a graduated rule through the candidate TTL', () => {
    const result = expectOk(
      expireUnevaluated(graduatedEntry(), new Date('2027-06-01T00:00:00.000Z')),
    );
    expect(result.transition.reason).toBe('not_expirable');
    expect(result.entry.lifecycle?.state).toBe('graduated');
  });

  it('does not retire an entry that has no expiry at all', () => {
    const { expiresAt: _no, ...noExpiry } = candidate();
    void _no;
    const result = expectOk(expireUnevaluated(noExpiry, new Date('2027-06-01T00:00:00.000Z')));
    expect(result.transition.reason).toBe('not_yet_expired');
  });
});

describe('distillation starts every rule as an unvalidated candidate', () => {
  const event = (runId: string, ruleIds: string[]): LearningEvent => ({
    schemaVersion: 1,
    id: `ev-${runId}`,
    occurredAt: '2026-11-28T10:00:00.000Z',
    runId,
    taskType: 'feature',
    outcome: 'failed',
    stacks: ['node-typescript'],
    affectedFiles: ['packages/core/src/a.ts'],
    ruleViolations: ruleIds.map((ruleId) => ({ ruleId, path: 'packages/core/src/a.ts' })),
    verification: { passed: 3, failed: 1, skipped: 0 },
    durationMs: 1200,
  });

  it('gives each distilled candidate the candidate lifecycle with no delta, and the TTL', () => {
    const runs = Array.from({ length: MIN_RECURRING_RUNS }, (_, i) =>
      event(`r${i}`, ['ARCH-CORE-001']),
    );
    const [distilled] = distillCandidates(runs, new Date('2026-11-01T00:00:00.000Z'));
    expect(distilled?.lifecycle).toEqual({ state: 'candidate', consecutiveRegressions: 0 });
    expect(distilled?.lifecycle?.delta).toBeUndefined();
    const ttlMs = Date.parse(distilled!.expiresAt!) - Date.parse(distilled!.createdAt);
    expect(ttlMs).toBe(CANDIDATE_TTL_DAYS * 24 * 3600 * 1000);
  });
});
