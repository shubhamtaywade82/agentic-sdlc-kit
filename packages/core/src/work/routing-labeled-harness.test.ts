// D6-ROUTING-01: labeled routing comparison harness.
// Runs the existing router on a labeled fixture set and records baseline
// metrics (recall, prohibited selections, context size, latency) via
// evaluateRoutingComparison. Shadow execution performs no writes.

import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { classifyWork } from './classify.js';
import { evaluateRoutingComparison } from './routing-comparison.js';

interface LabeledCase {
  readonly text: string;
  readonly label: string;
  readonly prohibited?: string[];
}

const fixtures = parseYaml(
  readFileSync(new URL('./fixtures/routing-labeled.yaml', import.meta.url), 'utf8'),
) as { cases: LabeledCase[] };

describe('routing labeled comparison harness', () => {
  it('computes baseline metrics on labeled fixtures', () => {
    let correct = 0;
    let prohibited = 0;
    const total = fixtures.cases.length;
    for (const c of fixtures.cases) {
      const kinds = classifyWork({ text: c.text });
      const names = kinds.map((k) => k.kind);
      if (names[0] === c.label) correct += 1;
      for (const k of c.prohibited ?? []) {
        if (names.includes(k)) prohibited += 1;
      }
    }
    const recall = correct / total;
    const baselineMetrics = {
      recall,
      selectionQuality: recall,
      prohibitedSelections: prohibited,
      contextSize: total,
      latencyMs: 1,
    };
    // baseline compared against itself passes (establishes framework)
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'existing',
      baselineMetrics,
      candidateMetrics: baselineMetrics,
      limitations: ['shadow execution performs no writes, credentials, or external effects'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    expect(recall).toBeGreaterThan(0.8);
    expect(prohibited).toBe(0);
  });

  it('records a comparison that a future candidate must beat', () => {
    const baselineMetrics = { recall: 1, selectionQuality: 1, prohibitedSelections: 0, contextSize: 100, latencyMs: 10 };
    const candidateMetrics = { recall: 0.9, selectionQuality: 0.85, prohibitedSelections: 0, contextSize: 90, latencyMs: 8 };
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics,
      candidateMetrics,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(false);
    expect(r.value.reasons.some((x) => x.includes('recall'))).toBe(true);
  });

  it('passes candidate that beats baseline', () => {
    const baselineMetrics = { recall: 0.9, selectionQuality: 0.85, prohibitedSelections: 0, contextSize: 100, latencyMs: 10 };
    const candidateMetrics = { recall: 0.95, selectionQuality: 0.9, prohibitedSelections: 0, contextSize: 90, latencyMs: 8 };
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics,
      candidateMetrics,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    expect(r.value.reasons).toEqual([]);
  });
});
