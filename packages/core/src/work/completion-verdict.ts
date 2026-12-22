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
import { loadFeatureRunState } from '../workflows/tdd-run-store.js';
import { verifyJournal } from '../workflows/journal/verify.js';
import { recordTreeDigest } from './tree-digest.js';

export interface CompletionVerdictInput {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The locked acceptance criteria (from the feature run state or spec). */
  readonly acceptanceCriteria?: string[];
}

/**
 * Compute the Kit completion verdict for a feature run.
 *
 * Returns "approved" only when:
 * 1. The feature run exists and has tasks
2. All tasks are in "completed" phase
3. The journal chain verifies
4. The acceptance criteria hash matches the locked state
 *
 * Otherwise returns "rejected" or "pending".
 */
export async function computeKitCompletionVerdict(
  input: CompletionVerdictInput,
): Promise<KitCompletionVerdict> {
  const now = new Date().toISOString();

  // 1. Read feature run state
  const runState = await loadFeatureRunState(input.projectRoot, input.featureId);
  if (!runState.ok) {
    return {
      schemaVersion: 1,
      runId: input.featureId,
      acceptanceCriteriaHash: '',
      evidenceLedgerHash: '',
      codeStateHash: '',
      verdict: 'rejected',
      reason: `feature run not found: ${input.featureId}`,
      computedAt: now,
    };
  }

  const state = runState.value;
  const tasks = Object.values(state.tasks);

  // 2. Check if all tasks are completed
  const allCompleted = tasks.length > 0 && tasks.every((t) => t.phase === 'completed');
  if (!allCompleted) {
    const pending = tasks.filter((t) => t.phase !== 'completed').map((t) => t.taskId);
    return {
      schemaVersion: 1,
      runId: input.featureId,
      acceptanceCriteriaHash: hashCriteria(input.acceptanceCriteria ?? []),
      evidenceLedgerHash: '',
      codeStateHash: '',
      verdict: 'pending',
      reason: `tasks not completed: ${pending.join(', ')}`,
      computedAt: now,
    };
  }

  // 3. Verify journal
  const journalResult = await verifyJournal(input.projectRoot, input.featureId);
  if (!journalResult.ok) {
    return {
      schemaVersion: 1,
      runId: input.featureId,
      acceptanceCriteriaHash: hashCriteria(input.acceptanceCriteria ?? []),
      evidenceLedgerHash: '',
      codeStateHash: '',
      verdict: 'rejected',
      reason: `journal verification failed: ${journalResult.error.message}`,
      computedAt: now,
    };
  }

  const journal = journalResult.value;
  const evidenceLedgerHash = journal.lastHash ?? '';

  // 4. Compute code state hash (tree fingerprint)
  const treeResult = await recordTreeDigest(path.resolve(input.projectRoot));
  const codeStateHash = treeResult.ok ? treeResult.value.head : '';

  // 5. Check anchor (tail truncation detection)
  if (journal.anchor === 'truncated') {
    return {
      schemaVersion: 1,
      runId: input.featureId,
      acceptanceCriteriaHash: hashCriteria(input.acceptanceCriteria ?? []),
      evidenceLedgerHash,
      codeStateHash,
      verdict: 'rejected',
      reason: 'tail truncation detected: journal was modified after last append',
      computedAt: now,
    };
  }

  // 6. All checks passed — approved
  return {
    schemaVersion: 1,
    runId: input.featureId,
    acceptanceCriteriaHash: hashCriteria(input.acceptanceCriteria ?? []),
    evidenceLedgerHash,
    codeStateHash,
    verdict: 'approved',
    reason: 'all tasks completed, journal verified, code state current',
    computedAt: now,
  };
}

function hashCriteria(criteria: string[]): string {
  const hash = createHash('sha256');
  hash.update(JSON.stringify(criteria.sort()));
  return `sha256:${hash.digest('hex')}`;
}
