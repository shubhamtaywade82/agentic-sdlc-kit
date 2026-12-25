// D6-SUPPORT-01: support promotion harness.

import { describe, expect, it } from 'vitest';

import { assessSupport } from './support-declaration.js';

describe('support promotion harness', () => {
  it('passes when all declarations have evidence and owner', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'compatibility-validation', scope: 'kit', owner: 'team', status: 'preview', evidenceRefs: ['AR-0028'], componentRevisions: ['d21723d7'], limitations: [] },
        { activity: 'ci-failure-diagnosis', scope: 'kit', owner: 'team', status: 'designed', evidenceRefs: ['AR-0010'], componentRevisions: ['b29e79f'], limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.insufficient).toEqual([]);
  });

  it('fails when a declaration lacks evidence', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'new-activity', scope: 'kit', owner: 'team', status: 'designed', evidenceRefs: [], componentRevisions: [], limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.insufficient).toContain('new-activity');
  });

  it('does not promote without evidence', () => {
    const r = assessSupport({
      declarations: [
        { activity: 'unproven', scope: 'kit', owner: 'team', status: 'supported', evidenceRefs: [], componentRevisions: [], limitations: [] },
      ],
    });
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
