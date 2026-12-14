// packages/core/src/workflows/feature-workflow/evidence.ts
//
// Evidence derived from one task-targeted verification run: the human-auditable excerpt,
// the digest of exactly what a verdict judged, and the SPEC §9.4 binding to the tree state.

import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Result } from '@agentic-sdlc-kit/contracts';
import { diffFingerprint, resolveHeadSha } from '../evidence-binding.js';
import { DEFAULT_REDACTION_POLICY, redactSecrets } from '../../secret-guard/redactor.js';
import { type ProcessResult } from '../../verification/process-runner.js';
import { featureRunPath } from '../tdd-run-store.js';

export interface EvidenceBinding {
  readonly headSha: string;
  readonly diffFingerprint: string;
  readonly outputReference: string;
}

/**
 * Digest of exactly what a verdict judged: the command, its exit, its
 * classification and its full output. A verdict names this id, so an audit
 * can tell whether two verdicts judged the same evidence.
 */
export function evidenceIdOf(command: readonly string[], result: ProcessResult): string {
  return createHash('sha256')
    .update(JSON.stringify([command, result.exitCode, result.classification, result.output]))
    .digest('hex');
}

/**
 * Human-auditable, bounded evidence line for a task-targeted phase
 * verification: exit code, failure classification, and a redacted
 * excerpt of the output tail. Same redaction and excerpt bound as
 * profile-level evidence.
 */
export function evidenceFromProcessResult(result: ProcessResult): string {
  const flat = result.output.replace(/\s+/g, ' ').trim().slice(-300);
  const excerpt = flat
    ? redactSecrets(flat, DEFAULT_REDACTION_POLICY, 'tool-output').redactedText
    : 'no output';
  const classification = result.classification === null ? 'none' : result.classification;
  return `exit=${result.exitCode ?? 'none'} classification=${classification} — ${excerpt}`;
}

/**
 * Stamp a check with the commit and the canonical fingerprint of the
 * task's planned files (SPEC §9.4). The output reference names the
 * durable run-state artifact and the record index inside it.
 */
export async function bindEvidence(
  projectRoot: string,
  featureId: string,
  likelyFiles: readonly string[],
  recordIndex: number,
): Promise<Result<EvidenceBinding>> {
  const fingerprint = await diffFingerprint(projectRoot, likelyFiles);
  if (!fingerprint.ok) return fingerprint;
  const statePath = featureRunPath(projectRoot, featureId);
  const relative = path.relative(projectRoot, statePath).split(path.sep).join('/');
  const reference = `${relative.startsWith('../') ? statePath : relative}#record=${recordIndex}`;
  return {
    ok: true,
    value: {
      headSha: await resolveHeadSha(projectRoot),
      diffFingerprint: fingerprint.value,
      outputReference: reference,
    },
  };
}
