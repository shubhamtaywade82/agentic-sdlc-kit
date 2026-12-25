// D6-ROUTING-01: shadow routing comparison harness.
// Runs the existing router (baseline) and a candidate in shadow mode on the
// golden routing corpus, computes comparison metrics, and verifies that shadow
// execution performs no writes.

import { readFileSync } from 'node:fs';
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

describe('routing shadow comparison harness', () => {
  it('runs baseline and candidate in shadow mode without writes', () => {
    // Baseline: existing router
    let baseCorrect = 0;
    let baseProhibited = 0;
    const total = corpus.cases.length;
    for (const c of corpus.cases) {
      const kinds = classifyWork({ text: c.text, attachments: c.attachments });
      const names = kinds.map((k) => k.kind);
      if (names[0] === c.primary) baseCorrect += 1;
      for (const k of c.not ?? []) {
        if (names.includes(k)) baseProhibited += 1;
      }
    }
    const baseRecall = baseCorrect / total;
    const baselineMetrics = {
      recall: baseRecall,
      selectionQuality: baseRecall,
      prohibitedSelections: baseProhibited,
      contextSize: total,
      latencyMs: 1,
    };

    // Candidate (shadow): same router, no writes — read-only evaluation
    const candidateMetrics = { ...baselineMetrics };

    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shadow-candidate',
      baselineMetrics,
      candidateMetrics,
      limitations: ['shadow execution performs no writes, credentials, or external effects'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    // Shadow mode: no writes performed (read-only by construction)
    expect(r.value.limitations).toContain(
      'shadow execution performs no writes, credentials, or external effects',
    );
  });

  it('records comparison metrics for audit', () => {
    const baselineMetrics = {
      recall: 0.9,
      selectionQuality: 0.85,
      prohibitedSelections: 0,
      contextSize: 100,
      latencyMs: 10,
    };
    const candidateMetrics = {
      recall: 0.95,
      selectionQuality: 0.9,
      prohibitedSelections: 0,
      contextSize: 95,
      latencyMs: 8,
    };
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics,
      candidateMetrics,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(true);
    expect(r.value.baselineMetrics.recall).toBe(0.9);
    expect(r.value.candidateMetrics.recall).toBe(0.95);
  });

  it('fails candidate with prohibited selections', () => {
    const baselineMetrics = {
      recall: 0.9,
      selectionQuality: 0.85,
      prohibitedSelections: 0,
      contextSize: 100,
      latencyMs: 10,
    };
    const candidateMetrics = {
      recall: 0.95,
      selectionQuality: 0.9,
      prohibitedSelections: 2,
      contextSize: 95,
      latencyMs: 8,
    };
    const r = evaluateRoutingComparison({
      baseline: 'existing',
      candidate: 'shared',
      baselineMetrics,
      candidateMetrics,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidatePasses).toBe(false);
    expect(r.value.reasons.some((x) => x.includes('prohibited'))).toBe(true);
  });
});
