// packages/core/src/dashboard/review-snapshot.test.ts
//
// Review runs are read from their own state files. The counts are taken from
// the findings with no blocking policy applied, and a run that cannot be read
// is named in the section's reason instead of being dropped.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ReviewFinding, ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { reviewRunPath } from '../workflows/review/review-run-store.js';
import { collectReviewSnapshots, summarizeReviewRun } from './review-snapshot.js';

function finding(id: string, overrides: Partial<ReviewFinding> = {}): ReviewFinding {
  return {
    id,
    severity: 'P1',
    axis: 'standards',
    classification: 'correctness',
    adjudication: 'confirmed',
    disposition: 'open',
    tool: 'review',
    location: { path: 'src/a.ts', line: 3 },
    title: `finding ${id}`,
    scenario: 'a scenario',
    impact: 'an impact',
    evidence: 'evidence text',
    evidenceRefs: [],
    action: 'fix it',
    ...overrides,
  };
}

function runState(runId: string, findings: ReviewFinding[]): ReviewRunState {
  return {
    schemaVersion: 1,
    runId,
    stage: 'resolve',
    baseRef: 'main',
    headRef: 'HEAD',
    revision: 'abc123',
    files: ['src/a.ts'],
    scannerRuns: [],
    findings,
    createdAt: '2026-12-12T10:00:00.000Z',
    updatedAt: '2026-12-12T10:05:00.000Z',
  };
}

async function projectWithRuns(files: Record<string, string>): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'review-snapshot-'));
  for (const [runId, content] of Object.entries(files)) {
    const target = reviewRunPath(root, runId);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content, 'utf8');
  }
  return root;
}

describe('summarizeReviewRun', () => {
  it('counts confirmed open findings by severity and separates hypotheses, waivers and fixes', () => {
    const summary = summarizeReviewRun(
      runState('REVIEW-001', [
        finding('F-001', { severity: 'P0' }),
        finding('F-002', { severity: 'Nit' }),
        finding('F-003', { adjudication: 'hypothesis' }),
        finding('F-004', { disposition: 'waived', waiverReason: 'accepted risk', waivedBy: 'human' }),
        finding('F-005', { disposition: 'fixed' }),
      ]),
    );
    expect(summary.counts).toEqual({ total: 5, confirmedOpen: 2, hypotheses: 1, waived: 1, fixed: 1 });
    expect(summary.confirmedOpenBySeverity).toEqual({ P0: 1, P1: 0, P2: 0, P3: 0, Nit: 1 });
  });

  it('carries the location of each finding, with a null line when the record has none', () => {
    const summary = summarizeReviewRun(
      runState('REVIEW-001', [finding('F-001', { location: { path: 'lib/x.rb' } })]),
    );
    expect(summary.findings[0]).toMatchObject({ id: 'F-001', path: 'lib/x.rb', line: null });
  });
});

describe('collectReviewSnapshots', () => {
  it('is ok and empty when no review has run', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'review-empty-'));
    expect(await collectReviewSnapshots(root)).toEqual({ status: 'ok', items: [] });
  });

  it('reads each run ordered by runId and names a corrupt run as partial, never drops it silently', async () => {
    const root = await projectWithRuns({
      'REVIEW-002': JSON.stringify(runState('REVIEW-002', [finding('F-001')])),
      'REVIEW-001': JSON.stringify(runState('REVIEW-001', [])),
      'REVIEW-003': '{ not json',
    });
    const result = await collectReviewSnapshots(root);
    expect(result.items.map((r) => r.runId)).toEqual(['REVIEW-001', 'REVIEW-002']);
    expect(result.status).toBe('partial');
    expect(result.reason).toContain('skipped 1 review run(s): REVIEW-003');
  });

  it('refuses a run whose file name and recorded runId disagree: the identity is not trusted', async () => {
    const root = await projectWithRuns({ 'REVIEW-001': JSON.stringify(runState('REVIEW-009', [])) });
    const result = await collectReviewSnapshots(root);
    expect(result.items).toEqual([]);
    expect(result.status).toBe('partial');
    expect(result.reason).toContain("REVIEW-001: file holds run 'REVIEW-009'");
  });

  it('is unavailable with the cause when the review directory cannot be read', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'review-blocked-'));
    const stateDir = path.dirname(path.dirname(reviewRunPath(root, 'X')));
    await fs.mkdir(path.dirname(stateDir), { recursive: true });
    await fs.writeFile(stateDir, 'not a directory');
    const result = await collectReviewSnapshots(root);
    expect(result.status).toBe('unavailable');
    expect(result.reason).toContain('cannot read');
  });
});
