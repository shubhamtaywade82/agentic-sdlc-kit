// packages/core/src/learning/graduation-store.ts
//
// Applies a hold-out bench delta to a stored engineering memory entry (issue #47, ADR-0030) and records
// the transition on the repository's journal. The store is written first, then the transition is
// journaled. If the journal append fails the entry has already changed, so the error says the change is
// not audited instead of reporting success.

import {
  Errors,
  err,
  ok,
  type BenchDelta,
  type GraduationPolicy,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent } from '../workflows/journal.js';
import { applyBenchDelta, type Transition } from './graduation.js';
import { readEngineeringMemory, writeEngineeringMemory } from './engineering-store.js';

/** The journal chain that records engineering-memory transitions for one repository. */
export const MEMORY_JOURNAL_CHAIN = 'engineering-memory';

export interface AppliedTransition {
  readonly entryId: string;
  readonly transition: Transition;
}

/**
 * Applies one delta to the stored entry with the given id, persists the result and journals the
 * transition. An unknown id, a retired entry or an unreadable store is refused before anything is written.
 */
export async function applyDeltaToMemory(
  projectRoot: string,
  entryId: string,
  delta: BenchDelta,
  policy: GraduationPolicy,
): Promise<Result<AppliedTransition>> {
  const memory = await readEngineeringMemory(projectRoot);
  if (!memory.ok) return memory;
  const current = memory.value.find((e) => e.id === entryId);
  if (current === undefined) {
    return err(Errors.contractInvalid('no engineering memory entry has that id', { entryId }));
  }
  const gate = applyBenchDelta(current, delta, policy);
  if (!gate.ok) return err(Errors.contractInvalid(`${entryId} refused: ${gate.refusal}`, { entryId }));
  const next = memory.value.map((e) => (e.id === entryId ? gate.entry : e));
  const written = await writeEngineeringMemory(projectRoot, next);
  if (!written.ok) return written;
  return journalTransition(projectRoot, entryId, gate.transition, delta);
}

async function journalTransition(
  projectRoot: string,
  entryId: string,
  transition: Transition,
  delta: BenchDelta,
): Promise<Result<AppliedTransition>> {
  const journal = await appendJournalEvent(projectRoot, {
    featureId: MEMORY_JOURNAL_CHAIN,
    kind: 'memory.graduation',
    actor: { kind: 'kit' },
    payload: {
      entryId,
      from: transition.from,
      to: transition.to,
      reason: transition.reason,
      successDelta: delta.successDelta,
      costDeltaPct: delta.costDeltaPct,
      reportDigest: delta.reportDigest,
    },
  });
  if (!journal.ok) {
    return err(
      Errors.internal(
        `${entryId} moved to ${transition.to} but the transition is not journaled: ${journal.error.message}`,
      ),
    );
  }
  return ok({ entryId, transition });
}
