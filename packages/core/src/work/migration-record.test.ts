import { describe, expect, it } from 'vitest';

import { migrateRecord } from './migration-record.js';

describe('migrateRecord', () => {
  it('separates known from unknown fields', () => {
    const r = migrateRecord({
      raw: { id: '1', status: 'done', legacyField: 'keep', extra: 42 },
      knownKeys: ['id', 'status'],
      fromVersion: 1,
      toVersion: 2,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.known).toEqual({ id: '1', status: 'done' });
    expect(r.value.preservedUnknowns).toEqual({ legacyField: 'keep', extra: 42 });
    expect(r.value.migration.fromVersion).toBe(1);
    expect(r.value.migration.toVersion).toBe(2);
  });

  it('preserves all fields when none are known (old schema)', () => {
    const r = migrateRecord({
      raw: { oldField: 'value', anotherOld: 99 },
      knownKeys: [],
      fromVersion: 0,
      toVersion: 1,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.known).toEqual({});
    expect(r.value.preservedUnknowns).toEqual({ oldField: 'value', anotherOld: 99 });
  });

  it('handles empty raw', () => {
    const r = migrateRecord({ raw: {}, knownKeys: ['id'], fromVersion: 1, toVersion: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.known).toEqual({});
    expect(r.value.preservedUnknowns).toEqual({});
  });

  it('preserves unknowns for historical continuation (rollback safety)', () => {
    const r = migrateRecord({
      raw: { id: 'rec-1', status: 'completed', unknownAuditField: 'do-not-lose', nested: { a: 1 } },
      knownKeys: ['id', 'status'],
      fromVersion: 1,
      toVersion: 2,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.preservedUnknowns).toHaveProperty('unknownAuditField');
    expect(r.value.preservedUnknowns).toHaveProperty('nested');
    expect(r.value.migration.limitations).toEqual([]);
  });

  it('records migration provenance', () => {
    const r = migrateRecord({
      raw: { id: 'x' },
      knownKeys: ['id'],
      fromVersion: 1,
      toVersion: 2,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.migration.migratedAt).toBeTruthy();
    expect(r.value.migration.schemaVersion).toBe(1);
  });
});
