import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ReviewFinding, ScannerRunSummary } from '@agentic-sdlc-kit/contracts';
import { serializeProfileYaml } from '../../project-profile/serializer.js';
import { verifyJournal } from '../journal.js';
import {
  finalizeReviewRun,
  recordReviewAnalysis,
  recordReviewCollection,
  resolveReviewFinding,
  reviewReportPaths,
  startReviewRun,
} from './index.js';

async function makeTempRepo(blockOn: Array<'P0' | 'P1' | 'P2'> = ['P0', 'P1']): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-review-wf-'));
  await fs.mkdir(path.join(dir, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(dir, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'review-test',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
      review: { required: false, blockOn },
    }),
  );
  return dir;
}

const P1_FINDING: ReviewFinding = {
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

describe('review-workflow', () => {
  it('refuses a same-lineage reviewer when significance is declared (§10.1)', async () => {
    const root = await makeTempRepo();
    const lineage = { agentId: 'claude-code', model: 'glm-5.3' };
    const refused = await startReviewRun({
      projectRoot: root,
      runId: 'REV-201',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'deadbeef',
      files: ['app/controllers/orders_controller.rb'],
      significance: 'significant',
      implementer: lineage,
      reviewer: lineage,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.message).toContain('independence');

    const independent = await startReviewRun({
      projectRoot: root,
      runId: 'REV-202',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'deadbeef',
      files: ['app/controllers/orders_controller.rb'],
      significance: 'significant',
      implementer: lineage,
      reviewer: { agentId: 'nexum-runner', model: 'glm-5.3' },
    });
    expect(independent.ok).toBe(true);
    if (independent.ok) expect(independent.value.stage).toBe('collect');
  });

  it('starts without identity declarations when significance is not declared', async () => {
    const root = await makeTempRepo();
    const started = await startReviewRun({
      projectRoot: root,
      runId: 'REV-203',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'deadbeef',
      files: ['README.md'],
    });
    expect(started.ok).toBe(true);
    if (started.ok) expect(started.value.stage).toBe('collect');
  });

  it('records revision-matched CI evidence and refuses CI evidence from another revision', async () => {
    const root = await makeTempRepo();
    const started = await startReviewRun({
      projectRoot: root,
      runId: 'REV-301',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'head-1',
      files: ['app/controllers/orders_controller.rb'],
    });
    expect(started.ok).toBe(true);

    const stale = await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-301',
      scannerRuns: [],
      findings: [],
      ciEvidence: {
        provider: 'github-actions',
        observedAt: '2026-12-23T00:00:00.000Z',
        checks: [{ name: 'test', status: 'passed', revision: 'head-0' }],
      },
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.error.message).toContain('CI_STALE');

    const collected = await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-301',
      scannerRuns: [],
      findings: [],
      contentFingerprint: 'fp-ci',
      ciEvidence: {
        provider: 'github-actions',
        observedAt: '2026-12-23T00:00:00.000Z',
        checks: [{ name: 'test', status: 'passed', revision: 'head-1' }],
      },
    });
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.value.ciEvidence?.checks[0]?.revision).toBe('head-1');

    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-301',
      standardsAssessment: 'No findings.',
      specificationAssessment: 'No spec.',
      findings: [],
    });
    const verified = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-301',
      currentRevision: 'head-1',
      currentFingerprint: 'fp-ci',
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.value.ciEvidence?.checks).toHaveLength(1);
  });

  it('enforces start -> collect -> analyze -> resolve -> verify and writes hash-chained journal', async () => {
    const root = await makeTempRepo();
    const started = await startReviewRun({
      projectRoot: root,
      runId: 'REV-101',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'deadbeef',
      files: ['app/controllers/orders_controller.rb'],
      actor: { kind: 'agent', host: 'gemini' },
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.value.stage).toBe('collect');

    const collected = await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-101',
      scannerRuns: [{ scannerId: 'rubocop', status: 'passed', findingCount: 0, required: true }],
      findings: [],
      contentFingerprint: 'fp-1',
      codeIntelProvenance: {
        providerId: 'rfe',
        schemaVersion: '1.0',
        revision: 'deadbeef',
        truncated: false,
        unverifiedNotes: ['Dynamic send unverified'],
      },
    });
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.value.stage).toBe('analyze');

    const analyzed = await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-101',
      standardsAssessment: '1 confirmed P1 authorization defect.',
      specificationAssessment: 'Matches SPEC-001.',
      findings: [P1_FINDING],
    });
    expect(analyzed.ok).toBe(true);
    if (!analyzed.ok) return;
    expect(analyzed.value.stage).toBe('resolve');

    const blockedVerify = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-101',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp-1',
    });
    expect(blockedVerify.ok).toBe(false);

    const resolved = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-101',
      findingId: 'F-001',
      disposition: 'fixed',
    });
    expect(resolved.ok).toBe(true);

    const staleVerify = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-101',
      currentRevision: 'cafebabe',
      currentFingerprint: 'fp-1',
    });
    expect(staleVerify.ok).toBe(false);

    const unverifiedFix = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-101',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp-1',
    });
    expect(unverifiedFix.ok).toBe(false);
    if (!unverifiedFix.ok) expect(unverifiedFix.error.message).toContain('FIX_UNVERIFIED');

    // The fix is verified only by a later collection that records different content, then analyzed.
    await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-101',
      scannerRuns: [],
      findings: [],
      contentFingerprint: 'fp-2',
    });
    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-101',
      standardsAssessment: '1 confirmed P1 authorization defect.',
      specificationAssessment: 'Matches SPEC-001.',
      findings: [],
    });
    const verified = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-101',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp-2',
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.value.status).toBe('passed');
    expect(verified.value.findings[0]?.disposition).toBe('fixed');

    const reportPaths = reviewReportPaths(root, 'REV-101');
    const md = await fs.readFile(reportPaths.markdown, 'utf8');
    expect(md).toContain('Standards assessment');
    expect(md).toContain('Specification assessment');
    expect(md).toContain('Dynamic send unverified');

    const journalCheck = await verifyJournal(root, 'REV-101');
    expect(journalCheck.ok).toBe(true);
    // start, collect, analyze, resolve, collect, analyze, finalize: the refused finalize writes nothing.
    if (journalCheck.ok) expect(journalCheck.value.eventCount).toBe(7);
  });

  it('requires waiverReason when waiving and refuses analyze before collect', async () => {
    const root = await makeTempRepo();
    await startReviewRun({
      projectRoot: root,
      runId: 'REV-102',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'abc1234',
      files: ['a.rb'],
    });
    const skippedCollect = await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-102',
      standardsAssessment: 'ok',
      specificationAssessment: 'ok',
      findings: [P1_FINDING],
    });
    expect(skippedCollect.ok).toBe(false);

    await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-102',
      scannerRuns: [],
      findings: [],
    });
    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-102',
      standardsAssessment: '1 P1',
      specificationAssessment: 'ok',
      findings: [P1_FINDING],
    });
    const badWaiver = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-102',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'no',
    });
    expect(badWaiver.ok).toBe(false);
  });

  async function reachVerifyStage(
    root: string,
    runId: string,
    setup: {
      readonly fingerprint?: string;
      readonly scannerRuns?: readonly ScannerRunSummary[];
      readonly findings?: readonly ReviewFinding[];
    },
  ): Promise<void> {
    await startReviewRun({
      projectRoot: root,
      runId,
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'deadbeef',
      files: ['app/controllers/orders_controller.rb'],
    });
    await recordReviewCollection({
      projectRoot: root,
      runId,
      scannerRuns: [...(setup.scannerRuns ?? [])],
      findings: [],
      ...(setup.fingerprint !== undefined ? { contentFingerprint: setup.fingerprint } : {}),
    });
    await recordReviewAnalysis({
      projectRoot: root,
      runId,
      standardsAssessment: 'assessed',
      specificationAssessment: 'assessed',
      findings: [...(setup.findings ?? [])],
    });
  }

  it('refuses verification when the reviewed content changed after collection', async () => {
    const root = await makeTempRepo();
    await reachVerifyStage(root, 'REV-103', { fingerprint: 'fp-reviewed' });
    const drifted = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-103',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp-edited-later',
    });
    expect(drifted.ok).toBe(false);
    if (!drifted.ok) expect(drifted.error.message).toContain('CONTENT_CHANGED');

    const matching = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-103',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp-reviewed',
    });
    expect(matching.ok).toBe(true);
  });

  it('refuses verification when collection recorded no content fingerprint', async () => {
    const root = await makeTempRepo();
    await reachVerifyStage(root, 'REV-104', {});
    const res = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-104',
      currentRevision: 'deadbeef',
      currentFingerprint: 'anything',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('FINGERPRINT_MISSING');
  });

  it('blocks on a failed or skipped required scanner and tolerates optional or unflagged-but-passed ones', async () => {
    const root = await makeTempRepo();
    await reachVerifyStage(root, 'REV-105', {
      fingerprint: 'fp',
      scannerRuns: [
        { scannerId: 'brakeman', status: 'skipped', findingCount: 0, required: true },
        { scannerId: 'reek', status: 'failed', findingCount: 0, required: false },
      ],
    });
    const blocked = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-105',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.message).toContain('SCANNER_REQUIRED');

    const optionalRoot = await makeTempRepo();
    await reachVerifyStage(optionalRoot, 'REV-106', {
      fingerprint: 'fp',
      scannerRuns: [
        { scannerId: 'rubocop', status: 'passed', findingCount: 0, required: true },
        { scannerId: 'reek', status: 'failed', findingCount: 0, required: false },
      ],
    });
    const passed = await finalizeReviewRun({
      projectRoot: optionalRoot,
      runId: 'REV-106',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp',
    });
    expect(passed.ok).toBe(true);
  });

  it('does not block on a required scanner that ran and reported findings (the findings gate decides)', async () => {
    const root = await makeTempRepo(['P0']);
    await reachVerifyStage(root, 'REV-109', {
      fingerprint: 'fp',
      scannerRuns: [{ scannerId: 'rubocop', status: 'failed', findingCount: 2, required: true }],
    });
    const res = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-109',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp',
    });
    expect(res.ok).toBe(true);
  });

  it('refuses a waiver recorded by a declared agent and accepts one from a human', async () => {
    const root = await makeTempRepo();
    await reachVerifyStage(root, 'REV-107', { fingerprint: 'fp', findings: [P1_FINDING] });
    const agentWaiver = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-107',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'accepted for now',
      actor: { kind: 'agent', host: 'claude-code' },
    });
    expect(agentWaiver.ok).toBe(false);
    if (!agentWaiver.ok) {
      expect(agentWaiver.error.message).toContain('waiver.requires-human');
      expect(agentWaiver.error.message).toContain('kit_review_waive');
    }

    const humanWaiver = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-107',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'accepted by the tech lead',
      actor: { kind: 'human' },
    });
    expect(humanWaiver.ok).toBe(true);
    const verified = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-107',
      currentRevision: 'deadbeef',
      currentFingerprint: 'fp',
    });
    expect(verified.ok).toBe(true);
  });

  it('refuses a waiver that names no actor: waiving is an explicit human decision, never a default', async () => {
    const root = await makeTempRepo();
    await reachVerifyStage(root, 'REV-108', { fingerprint: 'fp', findings: [P1_FINDING] });
    const anonymous = await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-108',
      findingId: 'F-001',
      disposition: 'waived',
      waiverReason: 'accepted for now',
    });
    expect(anonymous.ok).toBe(false);
    if (!anonymous.ok) expect(anonymous.error.message).toContain('waiver.requires-human');
  });
});
