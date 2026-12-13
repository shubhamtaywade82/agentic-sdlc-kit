// packages/core/src/dashboard/task-state.test.ts
//
// The state rules are pure: each case is a record history and a freshness
// verdict, so every branch of the dashboard's five states can be pinned
// without touching the filesystem.

import { describe, expect, it } from 'vitest';
import type { TddStepRecord } from '../tdd/cycle.js';
import {
  checkFromRecord,
  deriveTaskState,
  finalPassingRefactor,
  freshnessOf,
  gateSatisfied,
  isCheckRecord,
  type CurrentFingerprint,
  type TaskStateInput,
} from './task-state.js';

const T = '2026-12-12T10:00:00.000Z';
const bound = { headSha: 'a'.repeat(40), diffFingerprint: 'sha256:one', outputReference: 'state.json#record=0' };

function rec(phase: 'red' | 'green' | 'refactor', status: 'passed' | 'failed', extra: Partial<TddStepRecord> = {}): TddStepRecord {
  return { phase, status, timestamp: T, ...extra } as TddStepRecord;
}

const BASE: TaskStateInput = {
  hasPlanTask: true,
  completed: false,
  records: [],
  unmetDependencies: [],
  finalFreshness: null,
  fingerprintReason: null,
};

describe('deriveTaskState', () => {
  it('pending: a plan task with no recorded step and no unmet dependency', () => {
    expect(deriveTaskState(BASE)).toEqual({ state: 'pending', reason: null });
  });

  it('blocked: no recorded step yet, waiting on an unverified dependency', () => {
    const v = deriveTaskState({ ...BASE, unmetDependencies: ['TASK-001'] });
    expect(v).toEqual({ state: 'blocked', reason: 'waiting on TASK-001' });
  });

  it('running: a phase is recorded and the task is not complete', () => {
    expect(deriveTaskState({ ...BASE, records: [rec('red', 'failed')] })).toEqual({ state: 'running', reason: null });
  });

  it('failed: the latest phase gate did not pass, whatever came before it', () => {
    const records = [rec('red', 'passed'), rec('green', 'failed')];
    expect(deriveTaskState({ ...BASE, records })).toEqual({ state: 'failed', reason: 'green rejected: the targeted test failed after implementing' });
  });

  it('a rejected step that was retried and then satisfied the gate is not failed', () => {
    const records = [rec('green', 'failed'), rec('green', 'passed')];
    expect(deriveTaskState({ ...BASE, records }).state).toBe('running');
  });

  it('verified: completed with fresh evidence for the completion-gating check', () => {
    expect(deriveTaskState({ ...BASE, completed: true, finalFreshness: 'fresh' })).toEqual({ state: 'verified', reason: null });
  });

  it.each([
    ['stale', 'evidence stale: the planned files changed after the final check'],
    ['unbound', 'final check has no fingerprint binding (pre-T1.4): freshness cannot be proven'],
  ] as const)('blocked when the final check is %s', (freshness, reason) => {
    expect(deriveTaskState({ ...BASE, completed: true, finalFreshness: freshness })).toEqual({ state: 'blocked', reason });
  });

  it('blocked with the cause when the fingerprint could not be computed', () => {
    const v = deriveTaskState({
      ...BASE,
      completed: true,
      finalFreshness: 'unavailable',
      fingerprintReason: "Relevant path '../x' is not repo-relative",
    });
    expect(v.state).toBe('blocked');
    expect(v.reason).toContain('not repo-relative');
  });

  it('blocked when a completed task has no passing refactor check at all', () => {
    expect(deriveTaskState({ ...BASE, completed: true, finalFreshness: null }).state).toBe('blocked');
  });

  it('unknown, never guessed: the plan task is not available to decide dependencies or freshness', () => {
    const v = deriveTaskState({ ...BASE, hasPlanTask: false, records: [rec('red', 'failed')] });
    expect(v.state).toBe('unknown');
    expect(v.reason).toContain('plan task unavailable');
  });

  it('a red step that passes is rejected: the test passed before any implementation', () => {
    expect(deriveTaskState({ ...BASE, records: [rec('red', 'passed')] })).toEqual({
      state: 'failed',
      reason: 'red rejected: the targeted test passed before implementing',
    });
  });

  it('a rejection is reported even without the plan, because it needs no plan to be true', () => {
    expect(deriveTaskState({ ...BASE, hasPlanTask: false, records: [rec('green', 'failed')] }).state).toBe('failed');
  });
});

describe('freshnessOf', () => {
  const current = (value: string): CurrentFingerprint => ({ ok: true, value });

  it('fresh when the current planned-file fingerprint equals the recorded one', () => {
    expect(freshnessOf(rec('refactor', 'passed', bound), current('sha256:one'))).toBe('fresh');
  });

  it('stale when the planned files changed after the check', () => {
    expect(freshnessOf(rec('refactor', 'passed', bound), current('sha256:two'))).toBe('stale');
  });

  it('unbound when the record carries no fingerprint, whatever the files now hold', () => {
    expect(freshnessOf(rec('red', 'passed'), current('sha256:one'))).toBe('unbound');
  });

  it('unavailable when there is no plan to name the files, or the fingerprint failed', () => {
    expect(freshnessOf(rec('refactor', 'passed', bound), null)).toBe('unavailable');
    expect(freshnessOf(rec('refactor', 'passed', bound), { ok: false, reason: 'x' })).toBe('unavailable');
  });
});

describe('finalPassingRefactor', () => {
  it('is the last passing refactor, the record the kit gates completion on', () => {
    const records = [rec('refactor', 'passed', { ...bound, diffFingerprint: 'old' }), rec('refactor', 'failed'), rec('refactor', 'passed', bound)];
    expect(finalPassingRefactor(records)?.diffFingerprint).toBe('sha256:one');
  });

  it('is undefined when no refactor has passed', () => {
    expect(finalPassingRefactor([rec('red', 'passed')])).toBeUndefined();
  });
});

describe('checkFromRecord', () => {
  it('a zero exit is zero, not a number the record does not hold', () => {
    const r = rec('green', 'passed', { verification: { taskId: 'TASK-001', command: ['node', 'check.js'], classification: null, reason: 'exit 0' } });
    const c = checkFromRecord(r as never, 'fresh');
    expect(c.gate).toBe('satisfied');
    expect(c.exit).toEqual({ kind: 'zero' });
    expect(c.command).toEqual(['node', 'check.js']);
    expect(c.reason).toBe('exit 0');
  });

  it('a non-zero exit carries its classification', () => {
    const r = rec('red', 'failed', { result: 'FAIL', verification: { taskId: 'TASK-001', command: ['node'], classification: 'assertion', reason: 'a' } });
    expect(checkFromRecord(r as never, 'unbound').exit).toEqual({ kind: 'nonzero', classification: 'assertion' });
    expect(checkFromRecord(r as never, 'unbound').verdict).toBe('FAIL');
  });

  it('records without verification metadata show nulls, not invented values', () => {
    const c = checkFromRecord(rec('red', 'failed') as never, 'unbound');
    expect(c).toMatchObject({ gate: 'satisfied', command: null, exit: null, reason: null, verdict: null, headSha: null, diffFingerprint: null, evidenceRef: null });
  });

  it('gateSatisfied: red needs a failing test, green and refactor need a passing one', () => {
    expect(gateSatisfied(rec('red', 'failed') as never)).toBe(true);
    expect(gateSatisfied(rec('red', 'passed') as never)).toBe(false);
    expect(gateSatisfied(rec('green', 'failed') as never)).toBe(false);
    expect(gateSatisfied(rec('refactor', 'passed') as never)).toBe(true);
  });

  it('isCheckRecord excludes the completed marker', () => {
    expect(isCheckRecord(rec('completed' as never, 'passed'))).toBe(false);
    expect(isCheckRecord(rec('red', 'passed'))).toBe(true);
  });
});
