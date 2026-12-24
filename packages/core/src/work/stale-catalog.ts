// packages/core/src/work/stale-catalog.ts
//
// Universal work orchestration — stale catalog detection (D5-CAT-04).

import { createHash } from 'node:crypto';
import type { CatalogStaleness } from '@agentic-sdlc-kit/contracts';
import { catalogStalenessSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { resolveHeadSha } from '../workflows/evidence-binding.js';
import { recordTreeDigest } from './tree-digest.js';
import { runToSettlement } from '../verification/process-run.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BYTES = 1024 * 1024;

function fingerprintOf(files: Readonly<Record<string, string>>): string {
  const lines = Object.keys(files).sort().map((p) => `${p}:${files[p]}`).join('\n');
  return `sha256:${createHash('sha256').update(lines).digest('hex')}`;
}

export interface DetectStalenessInput {
  readonly rootPath: string;
  readonly recordedHeadSha?: string;
  readonly recordedTreeFingerprint?: string;
}

export async function detectCatalogStaleness(input: DetectStalenessInput): Promise<Result<CatalogStaleness>> {
  const currentHeadSha = await resolveHeadSha(input.rootPath);
  const digest = await recordTreeDigest(input.rootPath);
  if (!digest.ok) return digest as Result<CatalogStaleness>;

  const currentTreeFingerprint = fingerprintOf(digest.value.files);

  const gitRun = await runToSettlement('git', ['-C', input.rootPath, 'status', '--porcelain'], input.rootPath, GIT_TIMEOUT_MS, GIT_MAX_BYTES);
  const dirty = gitRun.spawnError === undefined && gitRun.exitCode === 0 && !gitRun.timedOut && !gitRun.truncated
    ? gitRun.stdout.trim().length > 0
    : undefined;

  const reasons: string[] = [];
  if (!input.recordedHeadSha) reasons.push('No recorded revision evidence; catalog is unbound');
  else if (input.recordedHeadSha !== currentHeadSha) reasons.push('HEAD commit changed');
  if (!input.recordedTreeFingerprint) {
    if (input.recordedHeadSha) reasons.push('No recorded tree fingerprint');
  } else if (input.recordedTreeFingerprint !== currentTreeFingerprint) {
    reasons.push('Working tree changed');
  }
  if (dirty) reasons.push('Working tree is dirty');

  const candidate: CatalogStaleness = {
    schemaVersion: 1,
    stale: reasons.length > 0,
    reasons,
    ...(input.recordedHeadSha ? { recordedHeadSha: input.recordedHeadSha } : {}),
    currentHeadSha,
    ...(input.recordedTreeFingerprint ? { recordedTreeFingerprint: input.recordedTreeFingerprint } : {}),
    currentTreeFingerprint,
    ...(dirty !== undefined ? { dirty } : {}),
  };

  const parsed = catalogStalenessSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`catalog staleness invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
