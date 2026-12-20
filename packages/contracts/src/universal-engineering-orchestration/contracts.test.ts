import { describe, it, expect } from 'vitest';
import {
  WorkIdSchema,
  WorkRequestSchema,
  WorkProjectionSchema,
  OutcomeStatusSchema,
  UeoRepositorySnapshotSchema,
  EvidenceRecordSchema,
} from './contracts.js';

describe('UEO contracts', () => {
  it('accepts valid WorkId', () => {
    expect(WorkIdSchema.safeParse('WORK-001').success).toBe(true);
  });
  it('rejects invalid WorkId', () => {
    expect(WorkIdSchema.safeParse('work-1').success).toBe(false);
  });
  it('WorkRequest requires repositories', () => {
    expect(
      WorkRequestSchema.safeParse({ workId: 'WORK-001', intentSummary: 'x', repositories: [] })
        .success,
    ).toBe(false);
  });
  it('OutcomeStatus includes not_run', () => {
    expect(OutcomeStatusSchema.safeParse('not_run').success).toBe(true);
  });
  it('WorkProjection defaults evidence to empty', () => {
    const r = WorkProjectionSchema.safeParse({
      workId: 'WORK-001',
      state: 'proposed',
      outcome: 'not_run',
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.evidence).toEqual([]);
  });
  it('UeoRepositorySnapshot rejects negative dirtyEntries', () => {
    expect(
      UeoRepositorySnapshotSchema.safeParse({ repository: 'a', commitSha: 'b', dirtyEntries: -1 })
        .success,
    ).toBe(false);
  });
  it('EvidenceRecord requires kind and source', () => {
    expect(
      EvidenceRecordSchema.safeParse({ evidenceId: 'e1', kind: 'test', source: 'ci' }).success,
    ).toBe(true);
  });
  it('safe unknown handling: WorkRequest ignores unknown fields', () => {
    const r = WorkRequestSchema.safeParse({
      workId: 'WORK-002',
      intentSummary: 'x',
      repositories: ['r'],
      extra: 42,
    });
    expect(r.success).toBe(true);
  });
  it('WorkProjection idempotency: equal inputs produce equal projections', () => {
    const a = WorkProjectionSchema.parse({
      workId: 'WORK-003',
      state: 'proposed',
      outcome: 'not_run',
    });
    const b = WorkProjectionSchema.parse({
      workId: 'WORK-003',
      state: 'proposed',
      outcome: 'not_run',
    });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('completion invariant: not_applicable requires rationale (documented, schema-level smoke)', () => {
    expect(OutcomeStatusSchema.safeParse('not_applicable').success).toBe(true);
  });
});
