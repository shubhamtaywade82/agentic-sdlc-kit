// D6-HARDENING-01: hardening assessment harness.

import { describe, expect, it } from 'vitest';

import { assessHardening } from './hardening-check.js';

describe('hardening assessment harness', () => {
  it('passes when all declared checks pass', () => {
    const r = assessHardening({
      checks: [
        { id: 'sandbox-escape', category: 'sandbox', status: 'pass', limitations: [] },
        { id: 'path-traversal', category: 'sandbox', status: 'pass', limitations: [] },
        { id: 'secret-redaction', category: 'redaction', status: 'pass', limitations: [] },
        { id: 'journal-recovery', category: 'recovery', status: 'pass', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.failed).toEqual([]);
  });

  it('fails when a check fails', () => {
    const r = assessHardening({
      checks: [
        { id: 'sandbox-escape', category: 'sandbox', status: 'pass', limitations: [] },
        { id: 'credential-isolation', category: 'credentials', status: 'fail', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.failed).toContain('credential-isolation');
  });

  it('reports not-run checks as limitations', () => {
    const r = assessHardening({
      checks: [
        { id: 'backup-restore', category: 'backup', status: 'not-run', limitations: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.notRun).toContain('backup-restore');
  });

  it('carries per-check limitations', () => {
    const r = assessHardening({
      checks: [{ id: 'perf', category: 'performance', status: 'pass', limitations: ['large-repo only'] }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.limitations).toContain('large-repo only');
  });
});
