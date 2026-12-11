// packages/core/src/recovery/gap.test.ts
//
// PORT-5 (ADR-0037): gap identity, progress/stuck/oscillation verdicts,
// and the honest-absence rule for pre-v2 records.
import { describe, expect, it } from 'vitest';
import {
  STUCK_GAP_ATTEMPTS,
  gapCode,
  gapIdOf,
  gapMemoryOf,
  gapOfRecord,
} from './gap.js';
import type { TddStepRecord } from '../tdd/cycle.js';

const V = (phase: string, classification: string, reason: string) => ({
  taskId: 'TASK-001',
  command: ['node', 'check.js'],
  classification,
  reason,
}) as never;

function failedRecord(phase: 'red' | 'green' | 'refactor', classification: string, reason: string): TddStepRecord {
  return {
    phase,
    status: 'failed',
    timestamp: '2026-12-11T10:00:00.000Z',
    verification: V(phase, classification, reason),
  } as TddStepRecord;
}

describe('gapIdOf — stable structural identity', () => {
  it('is identical for the same phase/classification/reason', () => {
    const a = gapIdOf('red', 'compilation', 'compilation or parse failure before tests could run');
    const b = gapIdOf('red', 'compilation', 'compilation or parse failure before tests could run');
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
  it('differs across phase, classification, and reason', () => {
    const base = gapIdOf('red', 'compilation', 'compilation or parse failure before tests could run');
    expect(gapIdOf('green', 'compilation', 'compilation or parse failure before tests could run')).not.toBe(base);
    expect(gapIdOf('red', 'assertion', 'compilation or parse failure before tests could run')).not.toBe(base);
    expect(gapIdOf('red', 'compilation', 'different reason text')).not.toBe(base);
  });
  it('surfaces a readable 12-char code', () => {
    const id = gapIdOf('red', 'compilation', 'r');
    expect(gapCode(id)).toHaveLength(12);
    expect(id.startsWith(gapCode(id))).toBe(true);
  });
});

describe('gapOfRecord — honest absence', () => {
  it('is null for pre-v2 records (no verification metadata)', () => {
    const record: TddStepRecord = { phase: 'red', status: 'failed', timestamp: 't' };
    expect(gapOfRecord(record)).toBeNull();
  });
  it('is null when classification is null (command passed… recorded as failed only by phase invariant)', () => {
    const record = {
      phase: 'green',
      status: 'failed',
      timestamp: 't',
      verification: { taskId: 'T', command: [], classification: null, reason: 'x' },
    } as never as TddStepRecord;
    expect(gapOfRecord(record)).toBeNull();
  });
});

describe('gapMemoryOf — verdicts', () => {
  const COMP = failedRecord('red', 'compilation', 'compilation or parse failure before tests could run');
  const ASSERT = failedRecord('red', 'assertion', 'targeted test executed and failed at an assertion');
  const DEP = failedRecord('red', 'dependency', 'a dependency could not be resolved or loaded');

  it('empty history is a no-gap first', () => {
    const m = gapMemoryOf([]);
    expect(m.current).toBeNull();
    expect(m.history).toEqual([]);
    expect(m.stuck).toBe(false);
  });

  it('a single attempt is first', () => {
    const m = gapMemoryOf([COMP]);
    expect(m.verdict).toBe('first');
    expect(m.currentStreak).toBe(1);
    expect(m.stuck).toBe(false);
  });

  it('a NEW gap after a previous one is progress', () => {
    const m = gapMemoryOf([COMP, ASSERT]);
    expect(m.verdict).toBe('progress');
    expect(m.currentStreak).toBe(1);
    expect(m.history).toHaveLength(2);
  });

  it('the same gap twice is stuck (verdict) but not yet withdrawn', () => {
    const m = gapMemoryOf([COMP, COMP]);
    expect(m.verdict).toBe('stuck');
    expect(m.currentStreak).toBe(2);
    expect(m.stuck).toBe(false); // withdrawal needs STUCK_GAP_ATTEMPTS
  });

  it(`the same gap ${STUCK_GAP_ATTEMPTS}x consecutively is withdrawn-stuck`, () => {
    const m = gapMemoryOf([COMP, COMP, COMP]);
    expect(m.verdict).toBe('stuck');
    expect(m.currentStreak).toBe(3);
    expect(m.stuck).toBe(true);
  });

  it('A → B → A is oscillating', () => {
    const m = gapMemoryOf([COMP, ASSERT, COMP]);
    expect(m.verdict).toBe('oscillating');
    // The STREAK counts consecutive attempts: the last COMP follows an
    // ASSERT, so the streak is 1 — oscillation is about the window
    // pattern, not the streak.
    expect(m.currentStreak).toBe(1);
    expect(m.stuck).toBe(false);
  });

  it('a streak interrupted by a new gap resets the streak count', () => {
    const m = gapMemoryOf([COMP, COMP, DEP, COMP]);
    expect(m.currentStreak).toBe(1);
    expect(m.stuck).toBe(false);
  });

  it('progress between gaps never trips stuck even at length 3', () => {
    const m = gapMemoryOf([COMP, DEP, ASSERT]);
    expect(m.verdict).toBe('progress');
    expect(m.stuck).toBe(false);
  });

  it('skips pre-v2 records rather than guessing a gap', () => {
    const preV2: TddStepRecord = { phase: 'red', status: 'failed', timestamp: 't' };
    const m = gapMemoryOf([preV2, COMP]);
    expect(m.history).toHaveLength(1);
    expect(m.current).not.toBeNull();
    expect(m.verdict).toBe('first');
  });
});
