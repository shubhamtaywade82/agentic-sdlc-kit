import { describe, expect, it } from 'vitest';

import { migrateRecord, rollbackMigration } from './migration-record.js';

describe('rollbackMigration', () => {
  it('reconstructs the original record', () => {
    const raw = { id: '1', status: 'done', legacyField: 'keep', extra: 42 };
    const r = migrateRecord({ raw, knownKeys: ['id', 'status'], fromVersion: 1, toVersion: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rb = rollbackMigration(r.value);
    expect(rb.ok).toBe(true);
    if (!rb.ok) return;
    expect(rb.value).toEqual(raw);
  });

  it('preserves unknowns on rollback', () => {
    const raw = { id: 'x', unknownAuditField: 'do-not-lose', nested: { a: 1 } };
    const r = migrateRecord({ raw, knownKeys: ['id'], fromVersion: 1, toVersion: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rb = rollbackMigration(r.value);
    expect(rb.ok).toBe(true);
    if (!rb.ok) return;
    expect(rb.value).toHaveProperty('unknownAuditField');
    expect(rb.value).toHaveProperty('nested');
  });

  it('handles empty record round-trip', () => {
    const raw = {};
    const r = migrateRecord({ raw, knownKeys: [], fromVersion: 0, toVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rb = rollbackMigration(r.value);
    expect(rb.ok).toBe(true);
    if (!rb.ok) return;
    expect(rb.value).toEqual({});
  });
});
