import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ReviewFinding } from '@agentic-sdlc-kit/contracts';
import { serializeProfileYaml } from '../../project-profile/serializer.js';
import {
  finalizeReviewRun,
  recordReviewAnalysis,
  recordReviewCollection,
  resolveReviewFinding,
  startReviewRun,
} from './index.js';

async function makeTempRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-review-integrity-'));
  await fs.mkdir(path.join(dir, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(dir, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'review-integrity',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
      review: { required: false, blockOn: ['P0', 'P1'] },
    }),
  );
  return dir;
}

const P1: ReviewFinding = {
  id: 'F-001',
  severity: 'P1',
  axis: 'standards',
  classification: 'authorization',
  adjudication: 'confirmed',
  disposition: 'open',
  tool: 'agent',
  location: { path: 'app/controllers/orders_controller.rb', line: 18 },
  title: 'Unscoped order lookup',
  scenario: 'Authenticated user supplies another tenant order id.',
  impact: 'Cross-tenant disclosure.',
  violatedContract: 'tenant scoping',
  evidence: 'Order.find(params[:id])',
  evidenceRefs: ['app/controllers/orders_controller.rb:18'],
  action: 'Scope lookup via current_tenant.orders.',
};

async function startRun(root: string, runId: string): Promise<void> {
  await startReviewRun({
    projectRoot: root,
    runId,
    baseRef: 'main',
    headRef: 'HEAD',
    revision: 'deadbeef',
    files: ['app/controllers/orders_controller.rb'],
  });
}

async function collectAndAnalyze(
  root: string,
  runId: string,
  fingerprint: string,
  findings: readonly ReviewFinding[],
): Promise<void> {
  await recordReviewCollection({
    projectRoot: root,
    runId,
    scannerRuns: [],
    findings: [],
    contentFingerprint: fingerprint,
  });
  await recordReviewAnalysis({
    projectRoot: root,
    runId,
    standardsAssessment: 'assessed',
    specificationAssessment: 'assessed',
    findings: [...findings],
  });
}

function verify(root: string, runId: string, fingerprint: string) {
  return finalizeReviewRun({
    projectRoot: root,
    runId,
    currentRevision: 'deadbeef',
    currentFingerprint: fingerprint,
  });
}

describe('review integrity: dispositions are owned by resolve, not by analysis input', () => {
  it('ignores a waiver or fixed disposition carried in analysis input for an existing finding', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-301');
    await collectAndAnalyze(root, 'REV-301', 'fp', [P1]);

    const forged = await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-301',
      standardsAssessment: 'assessed',
      specificationAssessment: 'assessed',
      findings: [{ ...P1, disposition: 'waived', waiverReason: 'accepted by lead', waivedBy: 'human' }],
    });
    expect(forged.ok).toBe(true);
    if (forged.ok) expect(forged.value.findings.find((f) => f.id === 'F-001')?.disposition).toBe('open');

    const blocked = await verify(root, 'REV-301', 'fp');
    expect(blocked.ok).toBe(false);
  });

  it('refuses a new finding that arrives already marked fixed', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-302');
    await recordReviewCollection({ projectRoot: root, runId: 'REV-302', scannerRuns: [], findings: [], contentFingerprint: 'fp' });
    const res = await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-302',
      standardsAssessment: 'assessed',
      specificationAssessment: 'assessed',
      findings: [{ ...P1, id: 'F-002', disposition: 'fixed' }],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('disposition is set by resolve');
  });
});

describe('review integrity: a fix is verified only by a later collection on changed content', () => {
  it('marks a fix pending and refuses finalization until content changes and is re-collected', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-303');
    await collectAndAnalyze(root, 'REV-303', 'fp-reviewed', [P1]);

    const fixed = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-303',
      findingId: 'F-001',
      disposition: 'fixed',
    });
    expect(fixed.ok).toBe(true);
    if (fixed.ok) {
      const f = fixed.value.findings.find((x) => x.id === 'F-001');
      expect(f?.disposition).toBe('fixed-pending-verify');
      expect(f?.fixedAtFingerprint).toBe('fp-reviewed');
    }

    const premature = await verify(root, 'REV-303', 'fp-reviewed');
    expect(premature.ok).toBe(false);
    if (!premature.ok) expect(premature.error.message).toContain('FIX_UNVERIFIED');

    await collectAndAnalyze(root, 'REV-303', 'fp-fixed', []);
    const verified = await verify(root, 'REV-303', 'fp-fixed');
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.value.findings.find((f) => f.id === 'F-001')?.disposition).toBe('fixed');
      expect(verified.value.summary.fixed).toBe(1);
    }
  });

  it('does not verify a fix when re-collection recorded the same content', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-304');
    await collectAndAnalyze(root, 'REV-304', 'fp-reviewed', [P1]);
    await resolveReviewFinding({ projectRoot: root, runId: 'REV-304', findingId: 'F-001', disposition: 'fixed' });

    await collectAndAnalyze(root, 'REV-304', 'fp-reviewed', []);
    const res = await verify(root, 'REV-304', 'fp-reviewed');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('FIX_UNVERIFIED');
  });

  it('a condition the collection re-detects on changed content reopens the fix instead of verifying it', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-306');
    await collectAndAnalyze(root, 'REV-306', 'fp-reviewed', [P1]);
    await resolveReviewFinding({ projectRoot: root, runId: 'REV-306', findingId: 'F-001', disposition: 'fixed' });

    // Unrelated content changed, and the deterministic check still detects the same condition.
    await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-306',
      scannerRuns: [],
      findings: [P1],
      contentFingerprint: 'fp-edited',
    });
    const reanalyzed = await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-306',
      standardsAssessment: 'assessed',
      specificationAssessment: 'assessed',
      findings: [P1],
    });
    expect(reanalyzed.ok).toBe(true);
    if (reanalyzed.ok) expect(reanalyzed.value.findings.find((f) => f.id === 'F-001')?.disposition).toBe('open');

    const res = await verify(root, 'REV-306', 'fp-edited');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('open confirmed blocking');
  });

  it('matches a re-detected condition to the recorded finding even when the new collection gave it another id', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-307');
    const structural: ReviewFinding = { ...P1, ruleId: 'migration-schema-sync' };
    await collectAndAnalyze(root, 'REV-307', 'fp-reviewed', [structural]);
    await resolveReviewFinding({ projectRoot: root, runId: 'REV-307', findingId: 'F-001', disposition: 'fixed' });

    const collected = await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-307',
      scannerRuns: [],
      findings: [{ ...structural, id: 'F-002' }],
      contentFingerprint: 'fp-edited',
    });
    expect(collected.ok).toBe(true);
    if (collected.ok) {
      expect(collected.value.findings).toHaveLength(1);
      expect(collected.value.findings[0]?.id).toBe('F-001');
      expect(collected.value.findings[0]?.disposition).toBe('open');
    }
  });

  it('refuses a fix when collection recorded no fingerprint to bind it to', async () => {
    const root = await makeTempRepo();
    await startRun(root, 'REV-305');
    await recordReviewCollection({ projectRoot: root, runId: 'REV-305', scannerRuns: [], findings: [] });
    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-305',
      standardsAssessment: 'assessed',
      specificationAssessment: 'assessed',
      findings: [P1],
    });
    const res = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-305',
      findingId: 'F-001',
      disposition: 'fixed',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('FINGERPRINT_MISSING');
  });
});
