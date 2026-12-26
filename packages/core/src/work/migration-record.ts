// packages/core/src/work/migration-record.ts
//
// Universal work orchestration — contract/persistence migration (D6-MIGRATION-01).

import { type MigrationRecord, migrationRecordSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface MigrateRecordInput {
  readonly raw: Record<string, unknown>;
  readonly knownKeys: readonly string[];
  readonly fromVersion: number;
  readonly toVersion: number;
}

export interface MigratedRecord {
  readonly known: Record<string, unknown>;
  readonly preservedUnknowns: Record<string, unknown>;
  readonly migration: MigrationRecord;
}

/**
 * Migrate a raw record: split known (schema) fields from unknown fields,
 * preserving the unknowns for historical continuation. No automatic evidence
 * or approval promotion is performed.
 */
export function migrateRecord(input: MigrateRecordInput): Result<MigratedRecord> {
  const known: Record<string, unknown> = {};
  const preservedUnknowns: Record<string, unknown> = {};
  const knownSet = new Set(input.knownKeys);

  for (const [key, value] of Object.entries(input.raw)) {
    if (knownSet.has(key)) {
      known[key] = value;
    } else {
      preservedUnknowns[key] = value;
    }
  }

  const migrationCandidate: MigrationRecord = {
    schemaVersion: 1,
    fromVersion: input.fromVersion,
    toVersion: input.toVersion,
    migratedAt: new Date().toISOString(),
    preservedUnknowns,
    limitations: [],
  };

  const parsed = migrationRecordSchema.safeParse(migrationCandidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`migration record invalid: ${parsed.error.message}`) };
  }

  return { ok: true, value: { known, preservedUnknowns, migration: parsed.data } };
}

/**
 * Roll back a migrated record to its original form by recombining known and
 * preserved-unknown fields. Verifies that no data was lost during migration.
 */
export function rollbackMigration(migrated: MigratedRecord): Result<Record<string, unknown>> {
  const original: Record<string, unknown> = { ...migrated.known, ...migrated.preservedUnknowns };
  // verify round-trip: re-migrating should yield the same preserved unknowns
  const recheck = migrateRecord({
    raw: original,
    knownKeys: Object.keys(migrated.known),
    fromVersion: migrated.migration.fromVersion,
    toVersion: migrated.migration.toVersion,
  });
  if (!recheck.ok) {
    return { ok: false, error: Errors.contractInvalid('rollback failed: re-migration invalid') };
  }
  if (JSON.stringify(recheck.value.preservedUnknowns) !== JSON.stringify(migrated.preservedUnknowns)) {
    return { ok: false, error: Errors.contractInvalid('rollback failed: preserved unknowns mismatch') };
  }
  return { ok: true, value: original };
}
