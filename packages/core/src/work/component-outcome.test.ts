import { describe, expect, it } from 'vitest';

import { evaluateAggregateOutcome } from './component-outcome.js';

describe('evaluateAggregateOutcome', () => {
  it('completed when all required components completed', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'kit', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'mods', status: 'completed', summary: 'done', limitations: [] },
      ],
      requiredComponentIds: ['kit', 'mods'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('completed');
  });

  it('partial when one component unverified', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'kit', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'mods', status: 'unverified', summary: 'pending', limitations: [] },
      ],
      requiredComponentIds: ['kit', 'mods'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('partial');
  });

  it('failed when a required component failed', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'kit', status: 'completed', summary: 'done', limitations: [] },
        { componentId: 'mods', status: 'failed', summary: 'boom', limitations: [] },
      ],
      requiredComponentIds: ['kit', 'mods'],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('failed');
  });

  it('preserves component outcomes', () => {
    const r = evaluateAggregateOutcome({
      componentOutcomes: [
        { componentId: 'kit', status: 'completed', summary: 'done', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.componentOutcomes).toHaveLength(1);
  });
});
