// packages/core/src/workflows/review/review-verdict.test.ts
//
// review-status/1 for real review runs in a real git repository, so the revision and the content fingerprint
// come from git and freshness is judged on real content. The verdict must agree with the feature gate, and a
// tampered journal must be an error, never a quiet "no review".
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ReviewStatusSchema } from '@agentic-sdlc-kit/contracts';
import { serializeProfileYaml } from '../../project-profile/serializer.js';
import { journalPath } from '../journal.js';
import {
  computeReviewContentFingerprint,
  finalizeReviewRun,
  recordReviewAnalysis,
  recordReviewCollection,
  startReviewRun,
} from './index.js';
import { reviewVerdictStatus } from './review-verdict.js';

const ROOTS: string[] = [];

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

/** A committed base, then an uncommitted change to app.ts: the reviewed content. */
async function makeRepo(): Promise<{ root: string; revision: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-review-verdict-'));
  ROOTS.push(root);
  git(root, ['init', '-q']);
  git(root, ['config', 'user.email', 'verdict@example.test']);
  git(root, ['config', 'user.name', 'verdict']);
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'review-verdict',
      stack: ['node-typescript'],
      commands: { test: [['pnpm', 'test']] },
      review: { required: false, blockOn: ['P0', 'P1'] },
    }),
  );
  await fs.writeFile(path.join(root, 'app.ts'), 'export const a = 1;\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'base']);
  await fs.writeFile(path.join(root, 'app.ts'), 'export const a = 2;\n');
  return { root, revision: git(root, ['rev-parse', 'HEAD']) };
}

/** A review run taken through collect, analyze and finalize on the current content. */
async function passedReview(root: string, revision: string, runId: string): Promise<void> {
  await startReviewRun({ projectRoot: root, runId, baseRef: 'HEAD', headRef: 'HEAD', revision, files: ['app.ts'] });
  const fp = await computeReviewContentFingerprint(root, revision);
  if (!fp.ok) throw new Error(fp.error.message);
  await recordReviewCollection({
    projectRoot: root,
    runId,
    scannerRuns: [],
    findings: [],
    contentFingerprint: fp.value,
  });
  await recordReviewAnalysis({
    projectRoot: root,
    runId,
    standardsAssessment: 'assessed',
    specificationAssessment: 'assessed',
    findings: [],
  });
  const fin = await finalizeReviewRun({
    projectRoot: root,
    runId,
    currentRevision: revision,
    currentFingerprint: fp.value,
  });
  if (!fin.ok) throw new Error(fin.error.message);
}

describe('review-status/1 verdict', () => {
  it('reports no verdict and a closed gate for a run that was never journaled', async () => {
    const { root } = await makeRepo();
    const res = await reviewVerdictStatus(root, 'REV-V0');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toMatchObject({ verdict: 'none', freshness: 'none', gateOpen: false });
    expect(res.value.reason).toMatch(/no review has been journaled/);
    expect(ReviewStatusSchema.safeParse(res.value).success).toBe(true);
  });

  it('reports a passed, fresh review as an open gate, agreeing with the feature gate', async () => {
    const { root, revision } = await makeRepo();
    await passedReview(root, revision, 'REV-V1');
    const res = await reviewVerdictStatus(root, 'REV-V1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toMatchObject({ verdict: 'passed', freshness: 'fresh', gateOpen: true, reason: null });
    expect(ReviewStatusSchema.safeParse(res.value).success).toBe(true);
  });

  it('reports the same review as stale, and the gate closed, once the reviewed content changes', async () => {
    const { root, revision } = await makeRepo();
    await passedReview(root, revision, 'REV-V2');
    await fs.writeFile(path.join(root, 'app.ts'), 'export const a = 3;\n');
    const res = await reviewVerdictStatus(root, 'REV-V2');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toMatchObject({ verdict: 'passed', freshness: 'stale', gateOpen: false });
    expect(res.value.reason).toMatch(/changed after the latest passed review/);
    expect(ReviewStatusSchema.safeParse(res.value).success).toBe(true);
  });

  it('refuses to report when the journal fails the trusted read, rather than showing no review', async () => {
    const { root, revision } = await makeRepo();
    await passedReview(root, revision, 'REV-V3');
    const file = journalPath(root, 'REV-V3');
    const text = await fs.readFile(file, 'utf8');
    expect(text).toContain('"status":"passed"');
    await fs.writeFile(file, text.replace('"status":"passed"', '"status":"failed"'), 'utf8');
    const res = await reviewVerdictStatus(root, 'REV-V3');
    expect(res.ok).toBe(false);
  });

  it('refuses an invalid run id before reading anything', async () => {
    const { root } = await makeRepo();
    const res = await reviewVerdictStatus(root, '../escape');
    expect(res.ok).toBe(false);
  });
});
