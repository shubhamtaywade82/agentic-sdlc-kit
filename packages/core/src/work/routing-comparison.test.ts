import { describe, expect, it } from 'vitest';

import { evaluateRoutingComparison } from './routing-comparison.js';

const BASE = { recall: 0.8, selectionQuality: 0.7, prohibitedSelections: 0, contextSize: 1000, latencyMs: 50 };

describe('evaluateRoutingComparison', () => {
  it('passes when candidate beats baseline', () => {
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics: BASE,
      candidateMetrics: { recall: 0.9, selectionQuality: 0.8, prohibitedSelections: 0, contextSize: 900, latencyMs: 60 },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    expect(r.value.reasons).toEqual([]);
  });

  it('fails on prohibited selections', () => {
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics: BASE,
      candidateMetrics: { recall: 0.9, selectionQuality: 0.8, prohibitedSelections: 1, contextSize: 900, latencyMs: 60 },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(false);
    expect(r.value.reasons.some((x) => x.includes('prohibited'))).toBe(true);
  });

  it('fails when recall drops', () => {
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics: BASE,
      candidateMetrics: { recall: 0.7, selectionQuality: 0.8, prohibitedSelections: 0, contextSize: 900, latencyMs: 60 },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(false);
  });

  it('fails when context size grows', () => {
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics: BASE,
      candidateMetrics: { recall: 0.9, selectionQuality: 0.8, prohibitedSelections: 0, contextSize: 1200, latencyMs: 60 },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(false);
  });
});
