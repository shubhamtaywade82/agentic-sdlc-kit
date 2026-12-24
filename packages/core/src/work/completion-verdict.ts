// packages/core/src/work/completion-verdict.ts
//
// Kit completion verdict (ECO-002 / ADR-0053 §3).
//
// The Kit owns governance authority: only the Kit can authorize
// completion of a Kit-governed task. This function computes the
// verdict from the feature run state, journal, and working tree.
//
// The host (Nexum) calls `kit journal <ID> --verify --json` and
// checks the returned verdict. The Kit computes:
//   - acceptanceCriteriaHash: hash of the locked acceptance criteria
//   - evidenceLedgerHash: hash of the last journal event
//   - codeStateHash: hash of the current working tree
//   - verdict: "approved" | "rejected" | "pending"

import { createHash } from 'node:crypto';
import path from 'node:path';
import type { KitCompletionVerdict } from '@agentic-sdlc-kit/contracts';
import { computeFingerprint, Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { loadFeatureRunState } from '../workflows/tdd-run-store.js';
import { verifyJournal } from '../workflows/journal/verify.js';
import { recordTreeDigest } from './tree-digest.js';
import { readCriteriaLock } from '../planning/criteria-lock/io.js';

export interface CompletionVerdictInput {
  readonly projectRoot: string;
  readonly featureId: string;
}

type Hashes = Pick<
  KitCompletionVerdict,
  'acceptanceCriteriaHash' | 'evidenceLedgerHash' | 'codeStateHash'
>;

type Refusal = { readonly verdict: 'rejected' | 'pending'; readonly reason: string };

// The schema needs a digest in every field. A verdict that is not approved has observed nothing, so
// it carries the SHA-256 of empty input.
const UNOBSERVED_DIGEST = createHash('sha256').digest('hex');
const UNOBSERVED: Hashes = {
  acceptanceCriteriaHash: UNOBSERVED_DIGEST,
  evidenceLedgerHash: UNOBSERVED_DIGEST,
  codeStateHash: UNOBSERVED_DIGEST,
};

function buildVerdict(
  runId: string,
  verdict: KitCompletionVerdict['verdict'],
  reason: string,
  hashes: Hashes = UNOBSERVED,
): KitCompletionVerdict {
  return {
    schemaVersion: 1,
    runId,
    ...hashes,
    verdict,
    reason,
    computedAt: new Date().toISOString(),
  };
}

export function refused(reason: string): Result<never> {
  return { ok: false, error: Errors.verificationFailed(reason) };
}

/** Steps 1-2: why the run cannot complete yet, or undefined when every task is completed. */
async function runRefusal(projectRoot: string, featureId: string): Promise<Refusal | undefined> {
  const runState = await loadFeatureRunState(projectRoot, featureId);
  if (!runState.ok) {
    return { verdict: 'rejected', reason: `feature run not found: ${featureId}` };
  }
  const tasks = Object.values(runState.value.tasks);
  const allCompleted = tasks.length > 0 && tasks.every((t) => t.phase === 'completed');
  if (!allCompleted) {
    const pending = tasks.filter((t) => t.phase !== 'completed').map((t) => t.taskId);
    return { verdict: 'pending', reason: `tasks not completed: ${pending.join(', ')}` };
  }
  return undefined;
}

/** Steps 3-4: the last journal event's hash, once the chain verifies and its tail anchor matches. */
export async function ledgerHash(projectRoot: string, featureId: string): Promise<Result<string>> {
  const journalResult = await verifyJournal(projectRoot, featureId);
  if (!journalResult.ok) {
    return refused(`journal verification failed: ${journalResult.error.message}`);
  }
  const journal = journalResult.value;
  if (journal.anchor === 'truncated') {
    return refused('tail truncation detected: journal was modified after last append');
  }
  if (journal.anchor === 'absent' || journal.lastHash === undefined) {
    return refused('no journal tail anchor: tail truncation cannot be ruled out');
  }
  return { ok: true, value: journal.lastHash };
}

/** Step 5: the hash Kit locked for the acceptance criteria. */
export async function criteriaHash(projectRoot: string, featureId: string): Promise<Result<string>> {
  const lockResult = await readCriteriaLock(projectRoot, featureId);
  if (!lockResult.ok) {
    return refused(`criteria lock unreadable: ${lockResult.error.message}`);
  }
  if (lockResult.value === null) {
    return refused(`no criteria lock for ${featureId}`);
  }
  return { ok: true, value: lockResult.value.lockHash };
}

/** Canonical fingerprint (ADR-0047) of every work file; fails when one cannot be read. */
export async function codeStateFingerprint(projectRoot: string): Promise<Result<string>> {
  const tree = await recordTreeDigest(path.resolve(projectRoot));
  if (!tree.ok) return tree;
  const entries = Object.entries(tree.value.files);
  const unreadable = entries.find(([, digest]) => !digest.startsWith('sha256:'));
  if (unreadable !== undefined) {
    const [file, digest] = unreadable;
    return refused(`unreadable file ${file} (${digest.slice('unreadable:'.length)})`);
  }
  return computeFingerprint(
    entries.map(([file]) => file),
    entries.map(([, digest]) => digest.slice('sha256:'.length)),
  );
}

/**
 * Compute the Kit completion verdict for a feature run.
 *
 * Returns "approved" only when, in order:
 * 1. The feature run exists.
 * 2. All tasks are in "completed" phase.
 * 3. The journal chain verifies.
 * 4. The tail anchor is "match" (not "truncated" or "absent").
 * 5. A criteria lock exists and is readable.
 * 6. The working tree can be fingerprinted (no unreadable files).
 *
 * Otherwise returns "rejected" or "pending".
 */
export async function computeKitCompletionVerdict(
  input: CompletionVerdictInput,
): Promise<KitCompletionVerdict> {
  const { projectRoot, featureId } = input;
  const refusal = await runRefusal(projectRoot, featureId);
  if (refusal !== undefined) return buildVerdict(featureId, refusal.verdict, refusal.reason);
  const evidenceLedgerHash = await ledgerHash(projectRoot, featureId);
  if (!evidenceLedgerHash.ok) {
    return buildVerdict(featureId, 'rejected', evidenceLedgerHash.error.message);
  }
  const acceptanceCriteriaHash = await criteriaHash(projectRoot, featureId);
  if (!acceptanceCriteriaHash.ok) {
    return buildVerdict(featureId, 'rejected', acceptanceCriteriaHash.error.message);
  }
  const codeStateHash = await codeStateFingerprint(projectRoot);
  if (!codeStateHash.ok) {
    const reason = `code state could not be fingerprinted: ${codeStateHash.error.message}`;
    return buildVerdict(featureId, 'rejected', reason);
  }
  return buildVerdict(
    featureId,
    'approved',
    'all tasks completed, journal verified, code state current',
    {
      acceptanceCriteriaHash: acceptanceCriteriaHash.value,
      evidenceLedgerHash: evidenceLedgerHash.value,
      codeStateHash: codeStateHash.value,
    },
  );
}
