// packages/core/src/workflows/review/review-verdict.ts
//
// The review-status/1 payload for one review run (contracts/src/review/review-status.ts). It reports the
// kit's own gate and decides nothing the gate does not: the verdict and the gate come from the helpers the
// feature gate uses (review-next-action.ts), and the journal is read through the trusted reader so a
// tampered journal is an error here, never a quiet "no review".

import { promises as fs } from 'node:fs';
import {
  REVIEW_STATUS_SCHEMA_VERSION,
  type Result,
  type ReviewFreshness,
  type ReviewStatus,
} from '@agentic-sdlc-kit/contracts';
import { journalPath } from '../journal.js';
import { readTrustedJournal } from '../journal-trust.js';
import { validateFeatureId } from '../tdd-run-store.js';
import { computeReviewContentFingerprint } from './content-fingerprint.js';
import {
  latestPassedReview,
  reviewGateStatus,
  type PassedReviewRecord,
} from './review-next-action.js';

async function journalExists(projectRoot: string, runId: string): Promise<boolean> {
  return fs.access(journalPath(projectRoot, runId)).then(
    () => true,
    () => false,
  );
}

async function freshnessOf(projectRoot: string, passed: PassedReviewRecord): Promise<ReviewFreshness> {
  const current = await computeReviewContentFingerprint(projectRoot, passed.revision);
  if (!current.ok) return 'unknown';
  return current.value === passed.fingerprint ? 'fresh' : 'stale';
}

/**
 * The verdict for one review run. A journal that exists but fails the trusted read is an error, never "no
 * review": the pane then shows unavailable instead of a missing or green state.
 */
export async function reviewVerdictStatus(
  projectRoot: string,
  runId: string,
): Promise<Result<ReviewStatus>> {
  const id = validateFeatureId(runId);
  if (!id.ok) return id;
  if (!(await journalExists(projectRoot, runId))) {
    return {
      ok: true,
      value: {
        schemaVersion: REVIEW_STATUS_SCHEMA_VERSION,
        runId,
        verdict: 'none',
        freshness: 'none',
        gateOpen: false,
        reason: `no review has been journaled for ${runId}`,
      },
    };
  }
  const trusted = await readTrustedJournal(projectRoot, runId);
  if (!trusted.ok) return trusted;
  const latest = await latestPassedReview(projectRoot, runId);
  const gate = await reviewGateStatus(projectRoot, runId);
  return {
    ok: true,
    value: {
      schemaVersion: REVIEW_STATUS_SCHEMA_VERSION,
      runId,
      verdict: latest ? 'passed' : 'none',
      freshness: latest ? await freshnessOf(projectRoot, latest) : 'none',
      gateOpen: gate.ok,
      reason: gate.ok ? null : gate.reason,
    },
  };
}
