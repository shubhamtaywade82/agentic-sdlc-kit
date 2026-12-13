// packages/core/src/dashboard/journal-snapshot.ts
//
// The journal-derived sections of a run: chain verification, the bounded event
// feed, and the governance events. Events are projected to their identity
// (seq, hash, kind, actor kind, task); payloads are never copied, so evidence
// text and paths cannot reach the dashboard through this section.

import {
  RUN_EVENT_WINDOW,
  type JournalEvent,
  type JournalEventItem,
  type RunEventsSnapshot,
  type RunGovernanceSnapshot,
  type RunJournalSnapshot,
  type SectionStatus,
} from '@agentic-sdlc-kit/contracts';
import { readJournal, verifyJournal } from '../workflows/journal.js';

/**
 * Journal kinds that change what the kit enforces or remembers: acceptance
 * criteria, tuning, lessons and memory promotion. A policy decision is not in
 * this set because the kit does not persist one.
 */
export const GOVERNANCE_KINDS: ReadonlySet<string> = new Set([
  'criteria.locked',
  'criteria.accepted',
  'tuning.applied',
  'tuning.rejected',
  'tuning.kept',
  'tuning.reverted',
  'lesson.activated',
  'lesson.encoded',
  'lesson.rejected',
  'memory.graduation',
]);

export const GOVERNANCE_REASON =
  'policy decisions and approvals are not persisted by the kit; showing governance journal events only';

export interface JournalSections {
  readonly journal: RunJournalSnapshot;
  readonly events: RunEventsSnapshot;
  readonly governance: RunGovernanceSnapshot;
}

export async function buildJournalSections(projectRoot: string, featureId: string): Promise<JournalSections> {
  const verified = await verifyJournal(projectRoot, featureId);
  if (!verified.ok) {
    const reason = verified.error.message;
    return {
      journal: { status: 'unavailable', reason, eventCount: null, anchor: null, lastEventKind: null, lastEventAt: null },
      events: { status: 'unavailable', reason, items: [] },
      governance: { status: 'unavailable', reason, items: [] },
    };
  }
  const read = await readJournal(projectRoot, featureId);
  if (!read.ok) {
    const reason = read.error.message;
    return {
      journal: { status: 'unavailable', reason, eventCount: verified.value.eventCount, anchor: null, lastEventKind: null, lastEventAt: null },
      events: { status: 'unavailable', reason, items: [] },
      governance: { status: 'unavailable', reason, items: [] },
    };
  }
  return sectionsFrom(verified.value, read.value);
}

function sectionsFrom(
  verdict: { readonly eventCount: number; readonly anchor: 'match' | 'absent' | 'truncated' },
  events: readonly JournalEvent[],
): JournalSections {
  const truncated = verdict.anchor === 'truncated';
  const tailReason = 'journal tail does not match the persisted anchor (possible truncation)';
  const status: SectionStatus = truncated ? 'partial' : 'ok';
  const items = events.map(toItem);
  const last = events[events.length - 1];
  const governance = items.filter((i) => GOVERNANCE_KINDS.has(i.kind)).slice(-RUN_EVENT_WINDOW);
  return {
    journal: {
      status,
      ...(truncated ? { reason: tailReason } : {}),
      eventCount: verdict.eventCount,
      anchor: verdict.anchor,
      lastEventKind: last?.kind ?? null,
      lastEventAt: last?.ts ?? null,
    },
    events: {
      status,
      ...(truncated ? { reason: tailReason } : {}),
      items: items.slice(-RUN_EVENT_WINDOW),
    },
    governance: { status: 'partial', reason: GOVERNANCE_REASON, items: governance },
  };
}

function toItem(e: JournalEvent): JournalEventItem {
  return {
    seq: e.seq,
    ts: e.ts,
    kind: e.kind,
    actorKind: e.actor.kind,
    taskId: e.taskId ?? null,
    hash: e.hash,
  };
}
