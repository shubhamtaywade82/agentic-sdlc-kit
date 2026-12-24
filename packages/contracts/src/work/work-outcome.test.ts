// packages/contracts/src/work/work-outcome.test.ts
import { describe, expect, it } from 'vitest';
import { WorkProgressSchema, WORK_PROGRESS_STATUSES } from './work-context.js';
import { WORK_OUTCOME_STATUSES, WorkOutcomeSchema } from './work-outcome.js';
import * as root from '../index.js';

const citation = {
  id: 'ev-1',
  type: 'citation',
  subject: 'packages/contracts/src/work/work-context.ts',
  result: 'read-only explanation of work progress statuses',
  supportsCompletion: true,
  limitations: [],
  recordedAt: '2026-12-23T10:00:00.000Z',
};

const outcome = {
  schemaVersion: 1,
  requestId: 'req-1',
  kind: 'explore',
  status: 'completed',
  maturity: 'exploratory',
  verification: 'evidence-citations',
  evidence: [citation],
  limitations: [],
  recordedAt: '2026-12-23T10:00:00.000Z',
};

describe('WorkOutcome contract (ADR-0058)', () => {
  it('accepts a completed exploratory outcome with one citation evidence record', () => {
    expect(WorkOutcomeSchema.parse(outcome)).toEqual(outcome);
  });

  it('rejects underscore spelling and statuses outside the outcome vocabulary', () => {
    expect(WorkOutcomeSchema.safeParse({ ...outcome, status: 'partially_completed' }).success).toBe(
      false,
    );
    for (const status of ['active', 'proposed', 'waiting', 'ready']) {
      expect(WorkOutcomeSchema.safeParse({ ...outcome, status }).success).toBe(false);
    }
  });

  it('rejects underscore maturity and accepts production-candidate', () => {
    expect(
      WorkOutcomeSchema.safeParse({ ...outcome, maturity: 'production_candidate' }).success,
    ).toBe(false);
    expect(
      WorkOutcomeSchema.safeParse({ ...outcome, maturity: 'production-candidate' }).success,
    ).toBe(true);
  });

  it('rejects a requestId that is not a single path segment', () => {
    for (const requestId of ['', '.', '..', '../x', 'a/b', 'a\\b', 'x\0y']) {
      expect(WorkOutcomeSchema.safeParse({ ...outcome, requestId }).success).toBe(false);
    }
    expect(WorkOutcomeSchema.safeParse({ ...outcome, requestId: 'work-20261223T0800' }).success).toBe(true);
  });

  it('rejects unknown keys such as revision or componentOutcomes', () => {
    expect(WorkOutcomeSchema.safeParse({ ...outcome, revision: 'abc' }).success).toBe(false);
    expect(WorkOutcomeSchema.safeParse({ ...outcome, componentOutcomes: [] }).success).toBe(false);
  });

  it('keeps WorkProgressSchema accepting exactly its eight statuses', () => {
    expect(WORK_PROGRESS_STATUSES).toEqual([
      'proposed',
      'ready',
      'active',
      'waiting',
      'partially-completed',
      'completed',
      'abandoned',
      'failed',
    ]);
    for (const status of WORK_PROGRESS_STATUSES) {
      expect(WorkProgressSchema.safeParse({ status }).success).toBe(true);
    }
    for (const status of ['partially_completed', 'running', 'done']) {
      expect(WorkProgressSchema.safeParse({ status }).success).toBe(false);
    }
  });

  it('limits outcome statuses to a subset of progress statuses and exports from root', () => {
    for (const status of WORK_OUTCOME_STATUSES) {
      expect(WORK_PROGRESS_STATUSES).toContain(status);
    }
    expect(root.WorkOutcomeSchema).toBe(WorkOutcomeSchema);
  });
});
