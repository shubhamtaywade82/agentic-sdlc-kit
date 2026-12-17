import type { RunMetrics } from './metrics.js';

// ---------------------------------------------------------------------------
// One run's metrics from its journal
// ---------------------------------------------------------------------------

interface TaskPhaseSlot {
  attempts: number;
  /** True when the slot's FIRST attempt recorded a pass. */
  firstPassed: boolean;
  /** True when the slot EVER passed (a slot that advanced is not blocked). */
  everPassed: boolean;
}

/** The journal fields the metrics read. */
interface JournalFact {
  readonly kind: string;
  readonly taskId?: string;
  readonly payload: Record<string, unknown>;
}

/** Running totals for one run's journal, filled event by event. */
interface Accumulator {
  readonly slots: Map<string, TaskPhaseSlot>;
  readonly tasks: Set<string>;
  greenFailures: number;
  redRejections: number;
  reviewLoops: number;
  strengthFailures: number;
}

function recordPhaseEvent(acc: Accumulator, kind: string, taskId: string, phase: string): void {
  const key = `${taskId}:${phase}`;
  acc.tasks.add(taskId);
  const slot = acc.slots.get(key) ?? { attempts: 0, firstPassed: false, everPassed: false };
  slot.attempts += 1;
  acc.slots.set(key, slot);
  if (kind === 'phase.recorded') {
    slot.everPassed = true;
    if (slot.attempts === 1) slot.firstPassed = true;
  } else if (kind === 'phase.failed' && phase === 'green') {
    acc.greenFailures += 1;
  } else if (kind === 'phase.rejected') {
    acc.redRejections += 1;
  }
}

function recordEvent(acc: Accumulator, e: JournalFact): void {
  const taskId = e.taskId ?? '_';
  const phase = typeof e.payload['phase'] === 'string' ? e.payload['phase'] : '';
  switch (e.kind) {
    case 'phase.recorded':
    case 'phase.failed':
    case 'phase.rejected':
      if (phase !== '') recordPhaseEvent(acc, e.kind, taskId, phase);
      break;
    case 'review.collected':
      acc.reviewLoops += 1;
      break;
    case 'strength.recorded':
      if (e.payload['status'] === 'failed') acc.strengthFailures += 1;
      break;
    default:
      break;
  }
}

// A task is blocked when a phase slot hit the recovery ceiling (3
// attempts) and NEVER passed: a slot that eventually advanced is slow,
// not blocked. firstPassed measures first-attempt quality; everPassed
// separates "slow" from "stuck".
function blockedTaskIds(slots: ReadonlyMap<string, TaskPhaseSlot>): Set<string> {
  const blocked = new Set<string>();
  for (const [key, slot] of slots) {
    if (slot.attempts >= 3 && !slot.everPassed) blocked.add(key.split(':')[0] ?? '_');
  }
  return blocked;
}

export function runMetricsFromEvents(events: ReadonlyArray<JournalFact>): RunMetrics {
  const acc: Accumulator = {
    slots: new Map(),
    tasks: new Set(),
    greenFailures: 0,
    redRejections: 0,
    reviewLoops: 0,
    strengthFailures: 0,
  };
  for (const e of events) recordEvent(acc, e);
  let firstPasses = 0;
  for (const slot of acc.slots.values()) {
    if (slot.firstPassed) firstPasses += 1;
  }
  return {
    tasks: acc.tasks.size,
    attempts: [...acc.slots.values()].reduce((n, s) => n + s.attempts, 0),
    firstPasses,
    phaseSlots: acc.slots.size,
    greenFailures: acc.greenFailures,
    redRejections: acc.redRejections,
    reviewLoops: acc.reviewLoops,
    blockedTasks: blockedTaskIds(acc.slots).size,
    strengthFailures: acc.strengthFailures,
  };
}
