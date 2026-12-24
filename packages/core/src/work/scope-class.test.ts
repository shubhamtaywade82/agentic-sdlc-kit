import { describe, expect, it } from 'vitest';

import { buildScopeAssessment, classifyScope } from './scope-class.js';

describe('classifyScope', () => {
  it('classifies excluded component', () => {
    const r = classifyScope({ componentId: 'x', hasRelationshipEvidence: false, isExcluded: true, isInaccessible: false, isCandidate: false });
    expect(r.scopeClass).toBe('excluded');
  });

  it('classifies inaccessible as unknown with limitation', () => {
    const r = classifyScope({ componentId: 'x', hasRelationshipEvidence: true, isExcluded: false, isInaccessible: true, isCandidate: false });
    expect(r.scopeClass).toBe('unknown');
    expect(r.limitations.length).toBeGreaterThan(0);
  });

  it('classifies supported with evidence', () => {
    const r = classifyScope({ componentId: 'x', hasRelationshipEvidence: true, isExcluded: false, isInaccessible: false, isCandidate: false });
    expect(r.scopeClass).toBe('supported');
  });

  it('classifies candidate when discovered but unverified', () => {
    const r = classifyScope({ componentId: 'x', hasRelationshipEvidence: false, isExcluded: false, isInaccessible: false, isCandidate: true });
    expect(r.scopeClass).toBe('candidate');
  });

  it('classifies unknown with no evidence', () => {
    const r = classifyScope({ componentId: 'x', hasRelationshipEvidence: false, isExcluded: false, isInaccessible: false, isCandidate: false });
    expect(r.scopeClass).toBe('unknown');
  });
});

describe('buildScopeAssessment', () => {
  it('builds a valid assessment', () => {
    const r = buildScopeAssessment([
      { componentId: 'a', scopeClass: 'supported', rationale: 'evidence' },
      { componentId: 'b', scopeClass: 'excluded', rationale: 'unrelated' },
    ], ['incomplete discovery']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.entries).toHaveLength(2);
    expect(r.value.limitations).toContain('incomplete discovery');
  });

  it('rejects empty rationale', () => {
    const r = buildScopeAssessment([{ componentId: 'a', scopeClass: 'candidate', rationale: '' }]);
    expect(r.ok).toBe(false);
  });
});
