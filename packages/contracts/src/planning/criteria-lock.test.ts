// packages/contracts/src/planning/criteria-lock.test.ts
//
// CriteriaLockSchema round-trip and fail-closed behavior (PORT-1).

import { describe, expect, it } from 'vitest';
import {
  CRITERIA_LOCK_SCHEMA_VERSION,
  CriteriaLockSchema,
  type CriteriaLock,
} from './index.js';

const HASH = 'a'.repeat(64);

function validLock(): CriteriaLock {
  return {
    schemaVersion: CRITERIA_LOCK_SCHEMA_VERSION,
    featureId: 'FEATURE-001',
    lockedAt: '2026-12-11T00:00:00.000Z',
    lockedBy: { kind: 'human' },
    entries: [
      {
        taskId: 'TASK-001',
        criteria: ['TASK-001 works', 'TASK-001 is fast'],
        criteriaHash: HASH,
      },
      {
        taskId: 'TASK-002',
        criteria: ['TASK-002 works'],
        criteriaHash: 'b'.repeat(64),
      },
    ],
    lockHash: 'c'.repeat(64),
  };
}

describe('CriteriaLockSchema', () => {
  it('accepts a well-formed lock and infers its type', () => {
    const parsed = CriteriaLockSchema.safeParse(validLock());
    expect(parsed.success).toBe(true);
  });

  it('rejects a non-hex or short criteria hash (fail closed)', () => {
    for (const badHash of ['toast', '', 'A'.repeat(64), 'a'.repeat(63)]) {
      const candidate = {
        ...validLock(),
        entries: [{ taskId: 'TASK-001', criteria: ['TASK-001 works'], criteriaHash: badHash }],
      };
      expect(CriteriaLockSchema.safeParse(candidate).success).toBe(false);
    }
  });

  it('rejects an empty criteria array — a task locks at least one criterion', () => {
    const candidate = {
      ...validLock(),
      entries: [{ taskId: 'TASK-001', criteria: [], criteriaHash: HASH }],
    };
    expect(CriteriaLockSchema.safeParse(candidate).success).toBe(false);
  });

  it('rejects an empty entries list — a lock locks at least one task', () => {
    expect(CriteriaLockSchema.safeParse({ ...validLock(), entries: [] }).success).toBe(false);
  });

  it('rejects an unknown schema version (forward-incompatible by design)', () => {
    expect(CriteriaLockSchema.safeParse({ ...validLock(), schemaVersion: 2 }).success).toBe(false);
  });

  it('requires a journal actor for lockedBy — the re-lock provenance is part of the lock', () => {
    expect(
      CriteriaLockSchema.safeParse({ ...validLock(), lockedBy: { kind: 'robot' } }).success,
    ).toBe(false);
    expect(
      CriteriaLockSchema.safeParse({
        ...validLock(),
        lockedBy: { kind: 'agent', host: 'claude-code' },
      }).success,
    ).toBe(true);
  });
});
