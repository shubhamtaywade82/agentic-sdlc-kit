import { describe, expect, it } from 'vitest';

import { assessPortability } from './portability-profile.js';

describe('assessPortability', () => {
  const profile = {
    hostId: 'mods',
    adapter: 'claude-code',
    supportedScenarios: ['AE-01', 'AE-02'],
    unsupportedOps: ['live-smoke'],
    limitations: [],
  };

  it('ok when all declared scenarios pass', () => {
    const r = assessPortability({ profile, passingScenarios: ['AE-01', 'AE-02'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.missingTests).toEqual([]);
  });

  it('not ok when a scenario lacks a passing test', () => {
    const r = assessPortability({ profile, passingScenarios: ['AE-01'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.missingTests).toContain('AE-02');
  });

  it('not ok when no scenarios declared', () => {
    const r = assessPortability({ profile: { ...profile, supportedScenarios: [] }, passingScenarios: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
  });

  it('carries profile limitations', () => {
    const r = assessPortability({ profile: { ...profile, limitations: ['no live test'] }, passingScenarios: ['AE-01', 'AE-02'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.limitations).toContain('no live test');
  });
});
