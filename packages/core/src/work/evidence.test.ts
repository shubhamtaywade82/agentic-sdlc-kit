// packages/core/src/work/evidence.test.ts

import { describe, expect, it } from 'vitest';
import { createEvidenceEnvelope, appendEvidence, finalizeEvidence } from './evidence.js';

describe('evidence', () => {
  it('creates an envelope', () => {
    const env = createEvidenceEnvelope({
      requestId: 'req-001',
      summary: 'Started work',
    });

    expect(env.requestId).toBe('req-001');
    expect(env.verdict).toBeNull();
    expect(env.records).toHaveLength(0);
    expect(env.summary).toBe('Started work');
  });

  it('appends records', () => {
    const env = createEvidenceEnvelope({
      requestId: 'req-001',
      summary: 'Started work',
    });

    const updated = appendEvidence(env, [
      { id: 'ev-1', type: 'check', subject: 'lint', result: 'pass', supportsCompletion: true, recordedAt: new Date().toISOString() },
    ], 'Lint passed');

    expect(updated.records).toHaveLength(1);
    expect(updated.summary).toBe('Lint passed');
  });

  it('finalizes with verdict', () => {
    const env = createEvidenceEnvelope({
      requestId: 'req-001',
      summary: 'Started work',
    });

    const finalized = finalizeEvidence(env, 'pass', 'All checks passed', ['No security scan']);

    expect(finalized.verdict).toBe('pass');
    expect(finalized.summary).toBe('All checks passed');
    expect(finalized.limitations).toContain('No security scan');
  });
});
