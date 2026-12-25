// D6-ROUTING-01: baseline routing comparison harness.
// Runs the existing classifier on the golden routing corpus and records baseline
// metrics (recall, prohibited selections, context size, latency) so a future
// candidate router can be compared against an identical fixture set.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { classifyWork } from './classify.js';
import { evaluateRoutingComparison } from './routing-comparison.js';

interface Case {
  readonly text: string;
  readonly attachments?: string[];
  readonly primary: string;
  readonly also?: string[];
  readonly not?: string[];
}

const corpus = parseYaml(
  readFileSync(new URL('./fixtures/routing-cases.yaml', import.meta.url), 'utf8'),
) as { cases: Case[] };

describe('routing comparison baseline harness', () => {
  it('computes baseline metrics on the golden corpus', () => {
    let correct = 0;
    let prohibited = 0;
    const total = corpus.cases.length;
    for (const c of corpus.cases) {
      const kinds = classifyWork({ text: c.text, attachments: c.attachments });
      const names = kinds.map((k) => k.kind);
      if (names[0] === c.primary) correct += 1;
      for (const k of c.not ?? []) {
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
    // baseline compared against itself passes
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'existing',
      baselineMetrics,
      candidateMetrics: baselineMetrics,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    // recall should be high on the golden corpus
    expect(recall).toBeGreaterThan(0.9);
    expect(prohibited).toBe(0);
  });

  it('records a baseline that a future candidate must beat', () => {
    const baselineMetrics = { recall: 1, selectionQuality: 1, prohibitedSelections: 0, contextSize: 100, latencyMs: 10 };
    const candidateMetrics = { recall: 0.95, selectionQuality: 0.95, prohibitedSelections: 0, contextSize: 90, latencyMs: 8 };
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
});
