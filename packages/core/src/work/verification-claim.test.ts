import { describe, expect, it } from 'vitest';

import { evaluateClaims } from './verification-claim.js';

describe('evaluateClaims', () => {
  it('supports integration claim only with integration evidence', () => {
    const comp = [{ id: 'c1', targetId: 'kit', type: 'component' as const, status: 'verified' as const, evidence: ['e1'], limitations: [] }];
    const integ = [{ id: 'i1', targetId: 'mods', type: 'integration' as const, status: 'verified' as const, evidence: [], limitations: [] }];
    const r = evaluateClaims({ componentClaims: comp, integrationClaims: integ, integrationEvidence: ['ci.json'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.integrationSupported).toBe(true);
    expect(r.value.integrationClaims[0].status).toBe('verified');
  });

  it('downgrades integration claim without evidence', () => {
    const comp = [{ id: 'c1', targetId: 'kit', type: 'component' as const, status: 'verified' as const, evidence: ['e1'], limitations: [] }];
    const integ = [{ id: 'i1', targetId: 'mods', type: 'integration' as const, status: 'verified' as const, evidence: [], limitations: [] }];
    const r = evaluateClaims({ componentClaims: comp, integrationClaims: integ, integrationEvidence: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.integrationSupported).toBe(false);
    expect(r.value.integrationClaims[0].status).toBe('unverified');
  });

  it('component pass alone does not imply integration', () => {
    const comp = [{ id: 'c1', targetId: 'kit', type: 'component' as const, status: 'verified' as const, evidence: ['e1'], limitations: [] }];
    const r = evaluateClaims({ componentClaims: comp, integrationClaims: [], integrationEvidence: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.integrationSupported).toBe(false);
  });
});
