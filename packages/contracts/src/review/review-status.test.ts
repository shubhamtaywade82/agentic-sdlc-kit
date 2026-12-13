// packages/contracts/src/review/review-status.test.ts
//
// review-status/1: the payload a host pane reads. The gate-consistency refinements are the point of the
// contract: a payload that says the gate is open while the verdict is missing, or the content is stale, must
// not parse.
import { describe, expect, it } from 'vitest';
import { ReviewStatusSchema } from './review-status.js';

const open = {
  schemaVersion: 1,
  runId: 'REV-1',
  verdict: 'passed',
  freshness: 'fresh',
  gateOpen: true,
  reason: null,
} as const;

const closed = {
  schemaVersion: 1,
  runId: 'REV-1',
  verdict: 'passed',
  freshness: 'stale',
  gateOpen: false,
  reason: 'the content changed after the latest passed review',
} as const;

describe('review-status/1 contract', () => {
  it('accepts an open gate: passed and fresh, with no reason', () => {
    expect(ReviewStatusSchema.safeParse(open).success).toBe(true);
  });

  it('accepts a closed gate that explains itself', () => {
    expect(ReviewStatusSchema.safeParse(closed).success).toBe(true);
  });

  it('refuses an open gate on a stale review', () => {
    expect(ReviewStatusSchema.safeParse({ ...open, freshness: 'stale' }).success).toBe(false);
  });

  it('refuses an open gate with no passed verdict', () => {
    expect(ReviewStatusSchema.safeParse({ ...open, verdict: 'none', freshness: 'none' }).success).toBe(false);
  });

  it('refuses a closed gate with no reason, so a closed pane always says why', () => {
    expect(ReviewStatusSchema.safeParse({ ...closed, reason: null }).success).toBe(false);
  });

  it('refuses an open gate that still carries a reason', () => {
    expect(ReviewStatusSchema.safeParse({ ...open, reason: 'stale' }).success).toBe(false);
  });

  it('refuses an unknown key, so a host cannot smuggle a verdict field the kit did not compute', () => {
    expect(ReviewStatusSchema.safeParse({ ...open, approved: true }).success).toBe(false);
  });

  it('refuses another schema version', () => {
    expect(ReviewStatusSchema.safeParse({ ...open, schemaVersion: 2 }).success).toBe(false);
  });

  it('refuses an unknown freshness value', () => {
    expect(ReviewStatusSchema.safeParse({ ...closed, freshness: 'probably' }).success).toBe(false);
  });
});
