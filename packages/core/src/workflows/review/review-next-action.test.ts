import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ReviewFinding } from '@agentic-sdlc-kit/contracts';
import { serializeProfileYaml } from '../../project-profile/serializer.js';
import { scaffoldSpecification } from '../../specification/scaffolder.js';
import { finalizeFeatureRun, runTddPhase, startFeatureRun } from '../feature-workflow.js';
import { computeNextAction } from '../next-action.js';
import { computeReviewContentFingerprint } from './content-fingerprint.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    encoding: 'utf8',
  }).trim();
}
import { exemptionPath } from '../../elicitation/clarification.js';
import {
  computeReviewNextAction,
  finalizeReviewRun,
  recordReviewAnalysis,
  recordReviewCollection,
  resolveReviewFinding,
  startReviewRun,
} from './index.js';

/** The fixture feature predates the clarification gate: a human exemption stands in for its answers. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

const FINDING: ReviewFinding = {
  id: 'F-001',
  severity: 'P1',
  axis: 'standards',
  classification: 'security',
  adjudication: 'confirmed',
  disposition: 'open',
  tool: 'agent',
  location: { path: 'src/a.ts', line: 10 },
  title: 'Missing auth guard',
  scenario: 'Unauthenticated call.',
  impact: 'Bypass.',
  evidence: 'No check before mutation.',
  evidenceRefs: ['src/a.ts:10'],
  action: 'Add auth check.',
};

async function reviewFeatureContent(root: string): Promise<{ revision: string; fingerprint: string }> {
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'feature content']);
  const revision = git(root, ['rev-parse', 'HEAD']);
  const fp = await computeReviewContentFingerprint(root, revision);
  if (!fp.ok) throw new Error(fp.error.message);
  return { revision, fingerprint: fp.value };
}

async function setupFeatureWithReviewGate(reviewRequired: boolean): Promise<{
  root: string;
  marker: string;
}> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-next-'));
  await exemptFromClarification(root, 'FEAT-001');
  const marker = path.join(root, '.done');
  git(root, ['init', '-q']);
  const script = path.join(root, 'check.js');
  await fs.writeFile(
    script,
    `const fs = require('node:fs'); if (!fs.existsSync(${JSON.stringify(marker)})) { console.error('AssertionError: missing'); process.exit(1); }`,
  );
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'gate-test',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
      review: { required: reviewRequired, blockOn: ['P0', 'P1'] },
    }),
  );
  await scaffoldSpecification({
    id: 'FEAT-001',
    title: 'Test Feature',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });
  await fs.mkdir(path.join(root, 'docs', 'plans', 'FEAT-001'), { recursive: true });
  await fs.writeFile(
    path.join(root, 'docs', 'plans', 'FEAT-001', 'plan.json'),
    JSON.stringify({
      featureId: 'FEAT-001',
      tasks: [
        {
          id: 'TASK-001',
          description: 'Implement',
          acceptanceCriteria: ['ACC-001: Works'],
          verification: { command: ['node', script], expectedStatus: 'passed' },
          dependencies: [],
          likelyFiles: ['src/a.ts'],
          estimatedScope: 's',
          risk: 'low',
        },
      ],
      edges: [],
      verticalSlices: [['TASK-001']],
    }),
  );
  return { root, marker };
}

describe('review next-action and feature gate', () => {
  it('computes bounded next actions through every review stage', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rev-seq-'));
    await exemptFromClarification(root, 'FEAT-001');
    const pending = await computeReviewNextAction({ projectRoot: root, runId: 'REV-201' });
    expect(pending.ok).toBe(true);
    if (pending.ok) {
      expect(pending.value.requiredAction).toBe('review.start');
      expect(pending.value.nextInvocation).toBe('kit review REV-201 start');
    }

    await startReviewRun({
      projectRoot: root,
      runId: 'REV-201',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'rev1',
      files: ['src/a.ts'],
    });
    const collect = await computeNextAction({ projectRoot: root, featureId: 'REV-201' });
    expect(collect.ok).toBe(true);
    if (collect.ok) expect(collect.value.requiredAction).toBe('review.collect');

    await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-201',
      scannerRuns: [],
      findings: [],
      contentFingerprint: 'fp-201',
    });
    const analyze = await computeReviewNextAction({ projectRoot: root, runId: 'REV-201' });
    if (analyze.ok) expect(analyze.value.requiredAction).toBe('review.analyze');

    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-201',
      standardsAssessment: '1 P1',
      specificationAssessment: 'ok',
      findings: [FINDING],
    });
    const resolve = await computeReviewNextAction({ projectRoot: root, runId: 'REV-201' });
    if (resolve.ok) expect(resolve.value.requiredAction).toBe('review.resolve');

    await resolveReviewFinding({
      projectRoot: root,
      runId: 'REV-201',
      findingId: 'F-001',
      disposition: 'fixed',
    });
    // A pending fix awaits a collection on changed content: the next action is collect, not verify.
    const awaiting = await computeReviewNextAction({ projectRoot: root, runId: 'REV-201' });
    expect(awaiting.ok).toBe(true);
    if (awaiting.ok) expect(awaiting.value.requiredAction).toBe('review.collect');

    const premature = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-201',
      currentRevision: 'rev1',
      currentFingerprint: 'fp-201',
    });
    expect(premature.ok).toBe(false);

    await recordReviewCollection({
      projectRoot: root,
      runId: 'REV-201',
      scannerRuns: [],
      findings: [],
      contentFingerprint: 'fp-201-fixed',
    });
    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'REV-201',
      standardsAssessment: '1 P1',
      specificationAssessment: 'ok',
      findings: [],
    });
    const finalized = await finalizeReviewRun({
      projectRoot: root,
      runId: 'REV-201',
      currentRevision: 'rev1',
      currentFingerprint: 'fp-201-fixed',
    });
    expect(finalized.ok).toBe(true);
    const done = await computeReviewNextAction({ projectRoot: root, runId: 'REV-201' });
    expect(done.ok).toBe(true);
    if (done.ok) expect(done.value.requiredAction).toBe('run.completed');
  });

  it('blocks finalizeFeatureRun when review.required is true and passes after review.finalized', async () => {
    const { root, marker } = await setupFeatureWithReviewGate(true);
    await startFeatureRun({ projectRoot: root, featureId: 'FEAT-001' });
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'red' });
    await fs.writeFile(marker, 'done');
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'green' });
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'refactor' });

    const blocked = await finalizeFeatureRun({ projectRoot: root, featureId: 'FEAT-001' });
    expect(blocked.ok).toBe(false);

    const { revision, fingerprint } = await reviewFeatureContent(root);
    await startReviewRun({
      projectRoot: root,
      runId: 'FEAT-001',
      baseRef: 'main',
      headRef: 'HEAD',
      revision,
      files: ['src/a.ts'],
    });
    await recordReviewCollection({ projectRoot: root, runId: 'FEAT-001', scannerRuns: [], findings: [], contentFingerprint: fingerprint });
    await recordReviewAnalysis({
      projectRoot: root,
      runId: 'FEAT-001',
      standardsAssessment: 'clean',
      specificationAssessment: 'clean',
      findings: [],
    });
    await finalizeReviewRun({ projectRoot: root, runId: 'FEAT-001', currentRevision: revision, currentFingerprint: fingerprint });

    const passed = await finalizeFeatureRun({ projectRoot: root, featureId: 'FEAT-001' });
    expect(passed.ok).toBe(true);
  });

  it('refuses completion when the content changed after the latest passed review', async () => {
    const { root, marker } = await setupFeatureWithReviewGate(true);
    await startFeatureRun({ projectRoot: root, featureId: 'FEAT-001' });
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'red' });
    await fs.writeFile(marker, 'done');
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'green' });
    await runTddPhase({ projectRoot: root, featureId: 'FEAT-001', taskId: 'TASK-001', phase: 'refactor' });

    const { revision, fingerprint } = await reviewFeatureContent(root);
    await startReviewRun({ projectRoot: root, runId: 'FEAT-001', baseRef: 'main', headRef: 'HEAD', revision, files: ['src/a.ts'] });
    await recordReviewCollection({ projectRoot: root, runId: 'FEAT-001', scannerRuns: [], findings: [], contentFingerprint: fingerprint });
    await recordReviewAnalysis({ projectRoot: root, runId: 'FEAT-001', standardsAssessment: 'clean', specificationAssessment: 'clean', findings: [] });
    await finalizeReviewRun({ projectRoot: root, runId: 'FEAT-001', currentRevision: revision, currentFingerprint: fingerprint });

    // A later edit to a reviewed file: the review no longer describes the content.
    await fs.writeFile(marker, 'changed after review');
    const stale = await finalizeFeatureRun({ projectRoot: root, featureId: 'FEAT-001' });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.error.message).toContain('content changed after the latest passed review');
  });
});
