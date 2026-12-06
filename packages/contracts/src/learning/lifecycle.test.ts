// The persisted lifecycle (ADR-0030). The schema is the last line of the fail-closed rule: a writer that
// bypasses the gate still cannot persist an unvalidated rule as graduated or suspect.
import { describe, expect, it } from 'vitest';
import {
  BenchDeltaSchema,
  EngineeringMemoryEntrySchema,
  GraduationPolicySchema,
  LearningLifecycleSchema,
} from './index.js';

const delta = {
  suiteName: 'fixture-suite',
  suiteVersion: '1.0.0',
  split: 'holdout' as const,
  baselineSuccessRate: 0.5,
  candidateSuccessRate: 0.7,
  successDelta: 0.2,
  successDeltaLowerBound: 0.05,
  successDeltaUpperBound: 0.35,
  costDeltaPct: 5,
  holdoutRuns: 10,
  reportDigest: 'a'.repeat(64),
  evaluatedAt: '2026-12-06T00:00:00.000Z',
};

describe('LearningLifecycleSchema: a validated state needs its evidence', () => {
  it('rejects a graduated rule with no bench delta', () => {
    expect(
      LearningLifecycleSchema.safeParse({ state: 'graduated', consecutiveRegressions: 0 }).success,
    ).toBe(false);
  });

  it('rejects a suspect rule with no bench delta', () => {
    expect(
      LearningLifecycleSchema.safeParse({ state: 'suspect', consecutiveRegressions: 1 }).success,
    ).toBe(false);
  });

  it('rejects a graduated rule that carries a regressing delta', () => {
    const regressing = {
      ...delta,
      successDelta: -0.1,
      successDeltaLowerBound: -0.2,
      successDeltaUpperBound: -0.02,
      candidateSuccessRate: 0.4,
    };
    expect(
      LearningLifecycleSchema.safeParse({
        state: 'graduated',
        consecutiveRegressions: 0,
        delta: regressing,
      }).success,
    ).toBe(false);
  });

  it('accepts a candidate with no delta, and a graduated rule with one', () => {
    expect(
      LearningLifecycleSchema.safeParse({ state: 'candidate', consecutiveRegressions: 0 }).success,
    ).toBe(true);
    expect(
      LearningLifecycleSchema.safeParse({ state: 'graduated', consecutiveRegressions: 0, delta })
        .success,
    ).toBe(true);
  });

  it('accepts a retired rule without a delta, since retirement can follow expiry', () => {
    expect(
      LearningLifecycleSchema.safeParse({ state: 'retired', consecutiveRegressions: 0 }).success,
    ).toBe(true);
  });
});

describe('BenchDeltaSchema: the evidence is hold-out, sized, and digested', () => {
  it('rejects a delta measured on the tune split', () => {
    expect(BenchDeltaSchema.safeParse({ ...delta, split: 'tune' }).success).toBe(false);
  });

  it('rejects a point estimate that lies outside its own interval', () => {
    expect(BenchDeltaSchema.safeParse({ ...delta, successDeltaLowerBound: 0.25 }).success).toBe(false);
    expect(BenchDeltaSchema.safeParse({ ...delta, successDeltaUpperBound: 0.1 }).success).toBe(false);
  });

  it('rejects a delta with no scored runs or a malformed digest', () => {
    expect(BenchDeltaSchema.safeParse({ ...delta, holdoutRuns: 0 }).success).toBe(false);
    expect(BenchDeltaSchema.safeParse({ ...delta, reportDigest: 'not-a-digest' }).success).toBe(
      false,
    );
  });
});

describe('EngineeringMemoryEntrySchema: legacy and lifecycle entries both parse', () => {
  const base = {
    schemaVersion: 1,
    id: 'entry-1',
    level: 'semantic',
    scope: 'project',
    scopeId: 'project',
    title: 't',
    content: 'c',
    source: { episodeIds: [], derivation: 'automatic' },
    confidence: 0.5,
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: [],
  };

  it('parses an entry written before the lifecycle existed', () => {
    expect(EngineeringMemoryEntrySchema.safeParse(base).success).toBe(true);
  });

  it('refuses a persisted graduated entry without evidence', () => {
    const bad = { ...base, lifecycle: { state: 'graduated', consecutiveRegressions: 0 } };
    expect(EngineeringMemoryEntrySchema.safeParse(bad).success).toBe(false);
  });
});

describe('GraduationPolicySchema: the thresholds are bounded', () => {
  const valid = { minDelta: 0, maxCostDeltaPct: 10, retireAfterRegressions: 2, minHoldoutRuns: 10 };

  it('accepts the defaults', () => {
    expect(GraduationPolicySchema.safeParse(valid).success).toBe(true);
  });

  it('refuses a negative minimum delta, which would graduate a regressing rule', () => {
    expect(GraduationPolicySchema.safeParse({ ...valid, minDelta: -0.05 }).success).toBe(false);
  });

  it('refuses a retirement threshold of 1, which would leave no suspect grace period', () => {
    expect(GraduationPolicySchema.safeParse({ ...valid, retireAfterRegressions: 1 }).success).toBe(
      false,
    );
  });
});
