import { describe, expect, it } from 'vitest';

import { assessSupport } from './support-declaration.js';

describe('assessSupport', () => {
  it('ok when all declarations have evidence and owner', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'compatibility-validation', scope: 'kit', owner: 'team', status: 'preview', evidenceRefs: ['AR-0028'], componentRevisions: ['d21723d7'], limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.insufficient).toEqual([]);
  });

  it('not ok when a declaration lacks evidence', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'compatibility-validation', scope: 'kit', owner: 'team', status: 'preview', evidenceRefs: [], componentRevisions: [], limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.insufficient).toContain('compatibility-validation');
  });

  it('not ok when no declarations', () => {
    const r = assessSupport({ declarations: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
  });

  it('carries limitations', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'a', scope: 's', owner: 'o', status: 'designed', evidenceRefs: ['e'], componentRevisions: [], limitations: ['gap'] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.limitations).toContain('gap');
  });
});
