import { describe, expect, it } from 'vitest';

import { buildCompatibilitySet, validateCompatibility } from './compatibility-validation.js';

const REV = {
  commitSha: 'a'.repeat(40),
  treeFingerprint: 'sha256:' + 'b'.repeat(64),
  capturedAt: '2026-12-26T00:00:00.000Z',
};

const REL = {
  schemaVersion: 1 as const,
  from: 'producer/component',
  to: 'consumer/component',
  type: 'consumes' as const,
  evidence: { file: 'plugins/PROVENANCE.json', commitSha: REV.commitSha },
  revision: REV,
  limitations: [],
};

describe('validateCompatibility', () => {
  it('compatible when revisions match', () => {
    const r = validateCompatibility({
      sourceComponent: 'producer',
      targetComponent: 'consumer',
      relationship: REL,
      sourceRevisionSha: REV.commitSha,
      targetRevisionSha: REV.commitSha,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.result).toBe('compatible');
    expect(r.value.violations).toEqual([]);
  });

  it('incompatible when source revision mismatches', () => {
    const r = validateCompatibility({
      sourceComponent: 'producer',
      targetComponent: 'consumer',
      relationship: REL,
      sourceRevisionSha: 'c'.repeat(40),
      targetRevisionSha: REV.commitSha,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.result).toBe('incompatible');
    expect(r.value.violations.length).toBeGreaterThan(0);
  });

  it('incompatible when evidence commit mismatches revision', () => {
    const badRel = { ...REL, evidence: { file: 'x', commitSha: 'd'.repeat(40) } };
    const r = validateCompatibility({
      sourceComponent: 'producer',
      targetComponent: 'consumer',
      relationship: badRel,
      sourceRevisionSha: REV.commitSha,
      targetRevisionSha: REV.commitSha,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.result).toBe('incompatible');
  });
});

describe('buildCompatibilitySet', () => {
  it('builds a valid set', () => {
    const v = validateCompatibility({
      sourceComponent: 'a',
      targetComponent: 'b',
      relationship: REL,
      sourceRevisionSha: REV.commitSha,
      targetRevisionSha: REV.commitSha,
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const r = buildCompatibilitySet({ validations: [v.value] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.validations).toHaveLength(1);
  });
});
