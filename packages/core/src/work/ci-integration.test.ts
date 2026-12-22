// packages/core/src/work/ci-integration.test.ts

import { describe, expect, it } from 'vitest';
import { ciFindingsToEvidence, mergeCiIntoEvidence, ciFindingsToLimitations } from './ci-integration.js';
import type { CiRunResult } from './ci-integration.js';
import type { EvidenceEnvelope } from '@agentic-sdlc-kit/contracts';

const makeRun = (overrides: Partial<CiRunResult> = {}): CiRunResult => ({
  runId: 'run-1',
  status: 'passed',
  findings: [],
  checksRun: ['lint', 'test'],
  durationMs: 1000,
  completedAt: new Date().toISOString(),
  ...overrides,
});

describe('ciFindingsToEvidence', () => {
  it('converts CI findings to evidence records', () => {
    const run = makeRun({
      status: 'failed',
      findings: [
        { id: 'f1', type: 'lint', severity: 'P2', message: 'Lint warning' },
        { id: 'f2', type: 'test', severity: 'P1', message: 'Test failed' },
      ],
    });
    const evidence = ciFindingsToEvidence(run, 'req-1');
    expect(evidence.length).toBeGreaterThanOrEqual(3);
  });

  it('handles passing run', () => {
    const run = makeRun();
    const evidence = ciFindingsToEvidence(run, 'req-1');
    expect(evidence.length).toBeGreaterThanOrEqual(1);
  });
});

describe('mergeCiIntoEvidence', () => {
  it('merges CI findings into existing envelope', () => {
    const envelope = {
      requestId: 'req-1',
      records: [],
      verdict: 'unknown' as const,
      summary: 'initial',
      limitations: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const run = makeRun();
    const merged = mergeCiIntoEvidence(envelope as unknown as EvidenceEnvelope, run);
    expect(merged.records.length).toBeGreaterThan(0);
  });
});

describe('ciFindingsToLimitations', () => {
  it('converts failed findings to limitations', () => {
    const run = makeRun({
      findings: [
        { id: 'f1', type: 'security', severity: 'P0', message: 'Vuln found' },
      ],
    });
    const limitations = ciFindingsToLimitations(run);
    expect(limitations).toHaveLength(1);
  });

  it('returns empty for all passing', () => {
    const run = makeRun();
    const limitations = ciFindingsToLimitations(run);
    expect(limitations).toHaveLength(0);
  });
});