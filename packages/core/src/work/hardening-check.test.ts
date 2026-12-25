import { describe, expect, it } from 'vitest';

import { assessHardening } from './hardening-check.js';

describe('assessHardening', () => {
  it('ok when all checks pass', () => {
    const r = assessHardening({
      checks: [
        { id: 'sandbox', category: 'sandbox', status: 'pass', limitations: [] },
        { id: 'redaction', category: 'redaction', status: 'pass', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.failed).toEqual([]);
    expect(r.value.notRun).toEqual([]);
  });

  it('not ok when a check fails', () => {
    const r = assessHardening({
      checks: [
        { id: 'sandbox', category: 'sandbox', status: 'pass', limitations: [] },
        { id: 'traversal', category: 'sandbox', status: 'fail', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.failed).toContain('traversal');
  });

  it('not ok when a check not run', () => {
    const r = assessHardening({
      checks: [{ id: 'backup', category: 'backup', status: 'not-run', limitations: [] }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.notRun).toContain('backup');
  });

  it('not ok when no checks', () => {
    const r = assessHardening({ checks: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
  });

  it('carries check limitations', () => {
    const r = assessHardening({
      checks: [{ id: 'x', category: 'c', status: 'pass', limitations: ['gap'] }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.limitations).toContain('gap');
  });
});
