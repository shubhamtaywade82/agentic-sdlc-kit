// packages/core/src/review/review.independence.test.ts
//
// SPEC §10.1 — for significant changes, the reviewer must be a different
// agent or model from the implementer. Independence that cannot be
// proven (undeclared identity) fails closed; minor changes never
// require identity.

import { describe, expect, it } from 'vitest';
import { requireIndependentReviewer, type IndependenceInput } from './independence.js';

const implementer = { agentId: 'claude-code', model: 'glm-5.3' };
const reviewer = { agentId: 'claude-code', model: 'glm-5.3' };

function decide(input: IndependenceInput): boolean {
  return requireIndependentReviewer(input).ok;
}

describe('reviewer independence (§10.1)', () => {
  it('refuses a same-lineage reviewer for a significant change', () => {
    expect(decide({ significance: 'significant', implementer, reviewer })).toBe(false);
  });

  it('accepts a different model, same agent', () => {
    expect(
      decide({ significance: 'significant', implementer, reviewer: { agentId: 'claude-code', model: 'other-model' } }),
    ).toBe(true);
  });

  it('accepts a different agent, same model', () => {
    expect(
      decide({ significance: 'significant', implementer, reviewer: { agentId: 'nexum-runner', model: 'glm-5.3' } }),
    ).toBe(true);
  });

  it('fails closed when either identity is undeclared for a significant change', () => {
    expect(decide({ significance: 'significant', reviewer })).toBe(false);
    expect(decide({ significance: 'significant', implementer })).toBe(false);
    expect(decide({ significance: 'significant' })).toBe(false);
  });

  it('treats empty-string identities as undeclared', () => {
    expect(
      decide({ significance: 'significant', implementer: { agentId: '', model: '' }, reviewer }),
    ).toBe(false);
  });

  it('never requires identity for a minor change', () => {
    expect(decide({ significance: 'minor' })).toBe(true);
    expect(decide({ significance: 'minor', implementer, reviewer })).toBe(true);
  });

  it('names the rule in its refusal', () => {
    const r = requireIndependentReviewer({ significance: 'significant', implementer, reviewer });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.message).toContain('independence');
      expect(r.error.message).toContain('significant');
    }
  });
});
