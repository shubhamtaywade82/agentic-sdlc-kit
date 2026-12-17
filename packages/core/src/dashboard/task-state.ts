// packages/core/src/dashboard/task-state.ts
//
// Pure rules that turn a task's recorded steps into the dashboard's state and
// each check's freshness. No I/O: the rules are tested with records alone.
// The completion rule is the kit's own (SPEC §9.4; feature-workflow's
// findStaleTasks): the last passing refactor must match the planned files now.

import type { CheckFreshness, CheckSnapshot, TaskState } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../tdd/cycle.js';

/** A recorded step that is a check: every record except the `completed` marker. */
export type CheckRecord = TddStepRecord & { readonly phase: 'red' | 'green' | 'refactor' };

export function isCheckRecord(record: TddStepRecord): record is CheckRecord {
  return record.phase !== 'completed';
}

/** The current fingerprint of a task's planned files, or why it could not be computed. */
export type CurrentFingerprint =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: string };

/**
 * The gate each phase enforces (tdd/cycle.ts advance): red needs the targeted
 * test to fail, green and refactor need it to pass. A rejected step is still
 * recorded, with the phase unchanged, so the rejection is a fact of the records.
 */
export function gateSatisfied(record: CheckRecord): boolean {
  return record.phase === 'red' ? record.status === 'failed' : record.status === 'passed';
}

function rejectionOf(record: CheckRecord): string {
  switch (record.phase) {
    case 'red':
      return 'red rejected: the targeted test passed before implementing';
    case 'green':
      return 'green rejected: the targeted test failed after implementing';
    case 'refactor':
      return 'refactor rejected: tests failed during refactoring';
  }
}

/** The record that gates completion: the last passing refactor. */
export function finalPassingRefactor(records: readonly TddStepRecord[]): TddStepRecord | undefined {
  return [...records].reverse().find((r) => r.phase === 'refactor' && r.status === 'passed');
}

/**
 * `current` is null when there is no plan task to name the files, so nothing
 * can be fingerprinted. A record without a binding cannot prove freshness,
 * whatever the files hold now: it is unbound, not fresh.
 */
export function freshnessOf(record: TddStepRecord, current: CurrentFingerprint | null): CheckFreshness {
  if (record.diffFingerprint === undefined) return 'unbound';
  if (current === null || !current.ok) return 'unavailable';
  return current.value === record.diffFingerprint ? 'fresh' : 'stale';
}

export function checkFromRecord(record: CheckRecord, freshness: CheckFreshness): CheckSnapshot {
  const v = record.verification;
  return {
    phase: record.phase,
    status: record.status,
    gate: gateSatisfied(record) ? 'satisfied' : 'rejected',
    verdict: record.result ?? null,
    command: v !== undefined && v.command.length > 0 ? [...v.command] : null,
    exit: v === undefined ? null : exitOf(v.classification),
    reason: v?.reason ?? null,
    timestamp: record.timestamp,
    freshness,
    headSha: record.headSha ?? null,
    diffFingerprint: record.diffFingerprint ?? null,
    evidenceRef: record.outputReference ?? null,
  };
}

/** Null classification means the command exited 0 (cycle.ts TddStepVerification). */
function exitOf(classification: string | null): CheckSnapshot['exit'] {
  return classification === null ? { kind: 'zero' } : { kind: 'nonzero', classification };
}

export interface TaskStateInput {
  /**
   * False when the plan task cannot be read (plan unloadable, or task absent
   * from it): dependencies and freshness then cannot be decided.
   */
  readonly hasPlanTask: boolean;
  readonly completed: boolean;
  readonly records: readonly TddStepRecord[];
  readonly unmetDependencies: readonly string[];
  /** Freshness of the completion-gating check; null when no passing refactor is recorded. */
  readonly finalFreshness: CheckFreshness | null;
  /** Why the fingerprint could not be computed, when it could not. */
  readonly fingerprintReason: string | null;
}

export interface TaskVerdict {
  readonly state: TaskState;
  readonly reason: string | null;
}

export function deriveTaskState(input: TaskStateInput): TaskVerdict {
  const latest = input.records[input.records.length - 1];
  // A rejected gate is a fact about the records, so it holds without the plan.
  if (latest !== undefined && isCheckRecord(latest) && !gateSatisfied(latest)) {
    return { state: 'failed', reason: rejectionOf(latest) };
  }
  if (!input.hasPlanTask) {
    return { state: 'unknown', reason: 'plan task unavailable: dependencies and freshness cannot be decided' };
  }
  if (input.completed) return completedVerdict(input);
  if (input.records.length > 0) return { state: 'running', reason: null };
  if (input.unmetDependencies.length > 0) {
    return { state: 'blocked', reason: `waiting on ${input.unmetDependencies.join(', ')}` };
  }
  return { state: 'pending', reason: null };
}

function completedVerdict(input: TaskStateInput): TaskVerdict {
  switch (input.finalFreshness) {
    case 'fresh':
      return { state: 'verified', reason: null };
    case 'stale':
      return { state: 'blocked', reason: 'evidence stale: the planned files changed after the final check' };
    case 'unbound':
      return {
        state: 'blocked',
        reason: 'final check has no fingerprint binding (pre-T1.4): freshness cannot be proven',
      };
    case 'unavailable':
      return { state: 'blocked', reason: `fingerprint unavailable: ${input.fingerprintReason ?? 'cause not recorded'}` };
    case null:
      return { state: 'blocked', reason: 'no passing refactor check is recorded' };
  }
}
