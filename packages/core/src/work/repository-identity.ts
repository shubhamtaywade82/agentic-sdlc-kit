// packages/core/src/work/repository-identity.ts
//
// Universal work orchestration — stable repository and component identity (D5-CAT-01).
//
// Captures a repository's identity together with revision evidence (HEAD commit
// and working-tree fingerprint) so that component identities can be bound to an
// exact revision rather than to a moving branch.

import { createHash } from 'node:crypto';
import type {
  CatalogComponent,
  RepositoryIdentity,
  RevisionEvidence,
} from '@agentic-sdlc-kit/contracts';
import { type Result } from '@agentic-sdlc-kit/contracts';
import { resolveHeadSha } from '../workflows/evidence-binding.js';
import { recordTreeDigest } from './tree-digest.js';
import { runToSettlement } from '../verification/process-run.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BYTES = 1024 * 1024;

function fingerprintOf(files: Readonly<Record<string, string>>): string {
  const lines = Object.keys(files)
    .sort()
    .map((p) => `${p}:${files[p]}`)
    .join('\n');
  return `sha256:${createHash('sha256').update(lines).digest('hex')}`;
}

async function gitOutput(projectRoot: string, args: readonly string[]): Promise<string | null> {
  const run = await runToSettlement('git', ['-C', projectRoot, ...args], projectRoot, GIT_TIMEOUT_MS, GIT_MAX_BYTES);
  if (run.spawnError === undefined && run.exitCode === 0 && !run.timedOut && !run.truncated) {
    return run.stdout.trim();
  }
  return null;
}

/**
 * Resolve a stable identity for a repository, including revision evidence.
 *
 * Fails closed when the working tree cannot be fingerprinted.
 */
export async function resolveRepositoryIdentity(
  rootPath: string,
  name?: string,
): Promise<Result<RepositoryIdentity>> {
  const id = name ?? rootPath.split(/[\\/]/).filter(Boolean).pop() ?? rootPath;
  const headSha = await resolveHeadSha(rootPath);
  const digest = await recordTreeDigest(rootPath);
  if (!digest.ok) return digest as Result<RepositoryIdentity>;

  const treeFingerprint = fingerprintOf(digest.value.files);
  const capturedAt = new Date().toISOString();

  const branch = await gitOutput(rootPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const status = await gitOutput(rootPath, ['status', '--porcelain']);
  const dirty = status !== null ? status.length > 0 : undefined;

  const limitations: string[] = [];
  if (headSha === 'NO_GIT') limitations.push('No git repository detected; revision evidence unavailable');

  return {
    ok: true,
    value: {
      id,
      name: id,
      path: rootPath,
      headSha,
      treeFingerprint,
      capturedAt,
      limitations,
      ...(branch ? { branch } : {}),
      ...(dirty !== undefined ? { dirty } : {}),
    },
  };
}

/**
 * Attach repository identity and revision evidence to a discovered component.
 */
export function attachRepositoryIdentity(
  component: CatalogComponent,
  repositoryId: string,
  revision: RevisionEvidence,
  componentPath?: string,
): CatalogComponent {
  return {
    ...component,
    repositoryId,
    ...(componentPath ? { path: componentPath } : component.path ? {} : {}),
    revision,
  };
}

export type { RevisionEvidence };
