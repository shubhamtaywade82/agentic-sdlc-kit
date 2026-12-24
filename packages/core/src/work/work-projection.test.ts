import { describe, expect, it } from 'vitest';

import { assertSingleWriter } from './work-projection.js';

describe('assertSingleWriter', () => {
  it('passes when one authoritative writer per scope', () => {
    const r = assertSingleWriter({
      projections: [
        { scope: 'global', writer: 'kit', authoritative: true, limitations: [] },
        { scope: 'global', writer: 'mods', authoritative: false, limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.violations).toEqual([]);
  });

  it('fails when two authoritative writers share a scope', () => {
    const r = assertSingleWriter({
      projections: [
        { scope: 'global', writer: 'kit', authoritative: true, limitations: [] },
        { scope: 'global', writer: 'mods', authoritative: true, limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.violations.length).toBeGreaterThan(0);
  });

  it('ignores non-authoritative (presentation) projections', () => {
    const r = assertSingleWriter({
      projections: [
        { scope: 'ws-1', writer: 'host', authoritative: false, limitations: [] },
        { scope: 'ws-1', writer: 'host2', authoritative: false, limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
  });

  it('detects duplicate authority across different scopes independently', () => {
    const r = assertSingleWriter({
      projections: [
        { scope: 'ws-a', writer: 'kit', authoritative: true, limitations: [] },
        { scope: 'ws-b', writer: 'kit', authoritative: true, limitations: [] },
        { scope: 'ws-b', writer: 'mods', authoritative: true, limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.violations).toHaveLength(1);
  });
});
