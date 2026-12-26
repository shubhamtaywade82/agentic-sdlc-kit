import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { migrateRecord } from './migration-record.js';

const FIXTURE_DIR = path.dirname(fileURLToPath(import.meta.url)) + '/fixtures/migration';

describe('migration fixtures', () => {
  it('migrates an old v0 record, preserving unknowns', () => {
    const raw = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'old-v0.json'), 'utf8'));
    const r = migrateRecord({ raw, knownKeys: ['id', 'status'], fromVersion: 0, toVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.known).toEqual({ id: 'work-run-001', status: 'completed' });
    expect(r.value.preservedUnknowns).toHaveProperty('legacyField');
    expect(r.value.preservedUnknowns).toHaveProperty('nested');
    expect(r.value.preservedUnknowns).toHaveProperty('createdAt');
    expect(r.value.migration.fromVersion).toBe(0);
    expect(r.value.migration.toVersion).toBe(1);
  });

  it('reads a current v1 record without migration', () => {
    const raw = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'current-v1.json'), 'utf8'));
    const r = migrateRecord({ raw, knownKeys: ['id', 'status', 'schemaVersion', 'migratedAt'], fromVersion: 1, toVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.known).toHaveProperty('id');
    expect(r.value.preservedUnknowns).toEqual({});
  });

  it('preserves unknowns for historical continuation (rollback safety)', () => {
    const raw = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'old-v0.json'), 'utf8'));
    const r = migrateRecord({ raw, knownKeys: ['id'], fromVersion: 0, toVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // original unknowns still present
    expect(r.value.preservedUnknowns).toHaveProperty('legacyField');
    expect(r.value.preservedUnknowns).toHaveProperty('createdAt');
  });
});
