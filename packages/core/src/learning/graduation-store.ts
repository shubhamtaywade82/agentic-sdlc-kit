// packages/core/src/learning/graduation-store.ts
//
// Applies hold-out bench deltas to stored engineering memory (issue #47, ADR-0030) and retires candidates
// whose TTL passed without evidence. Every transition is recorded on the repository's journal. The store is
// written first, then the transition is journaled. If the journal append fails the entry has already
// changed, so the error says the change is not audited instead of reporting success.

import {
  Errors,
  err,
  ok,
  type BenchDelta,
  type EngineeringMemoryEntry,
  type GraduationPolicy,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent } from '../workflows/journal.js';
import { applyBenchDelta, expireUnevaluated, type Transition } from './graduation.js';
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

/**
 * Retires each unreviewed distilled candidate whose TTL has passed with no bench delta (ADR-0030), and
 * returns the retired ids. Only entries tagged `candidate` are considered: a manually written entry shares
 * the staleness field, but it is not a candidate and is never retired here. Stops at the first transition
 * that cannot be journaled.
 */
export async function retireExpiredCandidates(projectRoot: string, now: Date): Promise<Result<string[]>> {
  const memory = await readEngineeringMemory(projectRoot);
  if (!memory.ok) return memory;
  const retired: AppliedTransition[] = [];
  const next = memory.value.map((entry) => {
    if (!isUnreviewedCandidate(entry)) return entry;
    const gate = expireUnevaluated(entry, now);
    if (!gate.ok || gate.transition.to !== 'retired') return entry;
    retired.push({ entryId: entry.id, transition: gate.transition });
    return gate.entry;
  });
  if (retired.length === 0) return ok([]);
  const written = await writeEngineeringMemory(projectRoot, next);
  if (!written.ok) return written;
  for (const { entryId, transition } of retired) {
    const journaled = await journalTransition(projectRoot, entryId, transition);
    if (!journaled.ok) return journaled;
  }
  return ok(retired.map((r) => r.entryId));
}

function isUnreviewedCandidate(entry: EngineeringMemoryEntry): boolean {
  return entry.tags.includes('candidate') && !entry.tags.includes('reviewed');
}

function evidencePayload(evidence: BenchDelta | undefined): Record<string, unknown> {
  if (evidence === undefined) return {};
  return {
    successDelta: evidence.successDelta,
    successDeltaLowerBound: evidence.successDeltaLowerBound,
    costDeltaPct: evidence.costDeltaPct,
    reportDigest: evidence.reportDigest,
  };
}

async function journalTransition(
  projectRoot: string,
  entryId: string,
  transition: Transition,
  evidence?: BenchDelta,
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
      ...evidencePayload(evidence),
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
