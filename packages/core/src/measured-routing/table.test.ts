// Measured routing (roadmap Phase 7, #48): the rules that keep it conservative.
import { describe, expect, it } from 'vitest';
import { MeasuredRoutingObservationSchema, type MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
import { aggregateObservations, chooseModel, DEFAULT_MIN_SAMPLES } from './table.js';

const obs = (i: number, model: string, verdict: 'passed' | 'failed', costUnits = 1, effort: 'low' | 'high' = 'low'): MeasuredRoutingObservation => ({
  schemaVersion: 1,
  id: `o-${model}-${i}`,
  occurredAt: '2026-11-28T10:00:00.000Z',
  taskType: 'feature',
  model,
  effort,
  verdict,
  tokensIn: 100,
  tokensOut: 50,
  costUnits,
  latencyMs: 900,
});

const many = (model: string, passRate: number, n: number, costUnits = 1, effort: 'low' | 'high' = 'low'): MeasuredRoutingObservation[] =>
  Array.from({ length: n }, (_, i) => obs(i, model, i < passRate * n ? 'passed' : 'failed', costUnits, effort));

describe('the observation contract', () => {
  it('refuses free text', () => {
    expect(MeasuredRoutingObservationSchema.safeParse({ ...obs(1, 'm', 'passed'), prompt: 'x' }).success).toBe(false);
  });
});

describe('aggregation', () => {
  it('one cell per task, model and effort, with counts and a deterministic order', () => {
    const cells = aggregateObservations([...many('b', 1, 2), ...many('a', 0.5, 4)]);
    expect(cells.map((c) => [c.model, c.n, c.successes])).toEqual([['a', 4, 2], ['b', 2, 2]]);
  });
});

describe('the choice', () => {
  const strong = aggregateObservations(many('strong-model', 0.9, DEFAULT_MIN_SAMPLES));
  const weak = aggregateObservations(many('weak-model', 0.3, DEFAULT_MIN_SAMPLES));
  // The policy default needs its own evidence before measured mode may move off it (rule 5).
  const defaultObs = many('default-model', 0.5, DEFAULT_MIN_SAMPLES);
  const defaultEvidence = aggregateObservations(defaultObs);
  const base = { taskType: 'feature', policyDefaultModel: 'default-model' } as const;

  it('an explicitly requested model always wins, even against strong evidence', () => {
    const choice = chooseModel([...strong], { ...base, requestedModel: 'user-pick', mode: 'measured' });
    expect(choice.model).toBe('user-pick');
    expect(choice.suggestion).toBeNull();
  });

  it('suggest-only is the default behaviour: it keeps the policy default and reports the suggestion', () => {
    const choice = chooseModel([...strong], { ...base, mode: 'suggest-only' });
    expect(choice.model).toBe('default-model');
    expect(choice.suggestion?.model).toBe('strong-model');
  });

  it('measured changes the model to a cell that clears the minimum sample, when the default has evidence', () => {
    expect(chooseModel([...strong, ...defaultEvidence], { ...base, mode: 'measured' }).model).toBe('strong-model');
  });

  it('measured keeps the default when the default has no evidence to compare against (no downgrade on hope)', () => {
    const choice = chooseModel([...strong], { ...base, mode: 'measured' });
    expect(choice.model).toBe('default-model');
    expect(choice.suggestion?.model).toBe('strong-model');
    expect(choice.reason).toMatch(/no evidence to compare/);
  });

  it('a sparse cell never drives a choice, however good it looks', () => {
    const sparse = aggregateObservations(many('lucky', 1, DEFAULT_MIN_SAMPLES - 1));
    const choice = chooseModel([...sparse], { ...base, mode: 'measured' });
    expect(choice.model).toBe('default-model');
    expect(choice.suggestion).toBeNull();
  });

  it('the cost ceiling excludes an expensive cell even when it is the best', () => {
    const expensive = aggregateObservations(many('expensive', 1, DEFAULT_MIN_SAMPLES, 50));
    const cheap = aggregateObservations(many('cheap', 0.7, DEFAULT_MIN_SAMPLES, 1));
    const choice = chooseModel([...expensive, ...cheap, ...defaultEvidence], { ...base, mode: 'measured', costCeilingUnits: 10 });
    expect(choice.model).toBe('cheap');
  });

  it('an over-budget default is replaced by the best model within the budget', () => {
    const overBudgetDefault = aggregateObservations(many('default-model', 1, DEFAULT_MIN_SAMPLES, 50));
    const cheap = aggregateObservations(many('cheap', 0.6, DEFAULT_MIN_SAMPLES, 1));
    const choice = chooseModel([...overBudgetDefault, ...cheap], { ...base, mode: 'measured', costCeilingUnits: 10 });
    expect(choice.model).toBe('cheap');
    expect(choice.reason).toMatch(/exceeds the cost ceiling/);
  });

  it('a cheaper candidate whose lower bound is below the default is never picked', () => {
    const defaultStrong = aggregateObservations(many('default-model', 0.9, 200));
    const cheap = aggregateObservations(many('cheap', 0.8, DEFAULT_MIN_SAMPLES, 1));
    expect(chooseModel([...defaultStrong, ...cheap], { ...base, mode: 'measured' }).model).toBe('default-model');
  });

  it('with a cost ceiling and no evidenced model within it, no model is named, in either mode', () => {
    const expensive = aggregateObservations(many('expensive', 1, DEFAULT_MIN_SAMPLES, 50));
    for (const mode of ['measured', 'suggest-only'] as const) {
      const choice = chooseModel([...expensive], { ...base, mode, costCeilingUnits: 10 });
      expect(choice.model).toBeNull();
      expect(choice.reason).toMatch(/refusing to name a model/);
    }
  });

  it('the winner is the highest lower bound: a perfect 30-run record (lower bound about 0.89) beats 80% over 200 (about 0.74)', () => {
    // Ranking uses the lower bound, not the raw rate: it rewards evidence, and a perfect record on
    // the minimum sample is still only moderately strong evidence. This test pins that rule.
    const cells = aggregateObservations([...many('steady', 0.8, 200), ...many('spiky', 1, DEFAULT_MIN_SAMPLES), ...defaultObs]);
    expect(chooseModel(cells, { ...base, mode: 'measured' }).model).toBe('spiky');
  });

  it('a larger sample at the same rate has a higher lower bound than a smaller one', () => {
    const cells = aggregateObservations([...many('small', 0.8, 30), ...many('large', 0.8, 300), ...defaultObs]);
    expect(chooseModel(cells, { ...base, mode: 'measured' }).model).toBe('large');
  });

  it('without eligible evidence, the policy default is kept and the reason says so', () => {
    const choice = chooseModel([...weak], { ...base, mode: 'measured', minSamples: 1000 });
    expect(choice.model).toBe('default-model');
    expect(choice.reason).toMatch(/keeping the policy default/);
  });
});

describe('routing without a policy default, and the effort it reports (#48, ADR-0054)', () => {
  const base = { taskType: 'feature', mode: 'suggest-only' as const, minSamples: 3 };
  const strong = aggregateObservations(many('strong-model', 0.9, 3, 1, 'high'));

  it('names no model when no default is configured, and still reports the table choice', () => {
    const choice = chooseModel(strong, { ...base, policyDefaultModel: null });
    expect(choice.model).toBeNull();
    expect(choice.precedence).toBe('no-model');
    expect(choice.suggestion?.model).toBe('strong-model');
  });

  it('names no model in measured mode without a default, however strong the evidence', () => {
    const choice = chooseModel(strong, { ...base, mode: 'measured', policyDefaultModel: null });
    expect(choice.model).toBeNull();
    expect(choice.precedence).toBe('no-model');
  });

  it('names no model when there is no evidence and no default', () => {
    const choice = chooseModel([], { ...base, policyDefaultModel: null });
    expect(choice.model).toBeNull();
    expect(choice.suggestion).toBeNull();
  });

  it('reports the policy default effort when the default stands, and no effort for an explicit model', () => {
    const standing = chooseModel(strong, { ...base, policyDefaultModel: 'default-model', policyDefaultEffort: 'medium' });
    expect(standing).toMatchObject({ model: 'default-model', effort: 'medium', precedence: 'policy-default' });
    const explicit = chooseModel(strong, { ...base, policyDefaultModel: 'default-model', requestedModel: 'user-pick' });
    expect(explicit).toMatchObject({ model: 'user-pick', effort: null, precedence: 'explicit' });
  });

  it('marks a measured move as precedence measured and carries the cell effort', () => {
    const defaultEvidence = aggregateObservations(many('default-model', 0.5, 3, 1, 'low'));
    const choice = chooseModel([...strong, ...defaultEvidence], {
      ...base,
      mode: 'measured',
      policyDefaultModel: 'default-model',
      policyDefaultEffort: 'low',
    });
    expect(choice).toMatchObject({ model: 'strong-model', effort: 'high', precedence: 'measured' });
  });
});
