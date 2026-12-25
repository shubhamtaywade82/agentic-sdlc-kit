// packages/contracts/src/work/migration-record.ts
//
// Universal work orchestration — contract/persistence migration (D6-MIGRATION-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const MigrationRecordSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Source schema version migrated from. */
  fromVersion: z.number().int().min(0),
  /** Target schema version migrated to. */
  toVersion: z.number().int().min(0),
  /** When the migration was performed (ISO 8601). */
  migratedAt: z.string().min(1),
  /** Unknown fields preserved from the source record. */
  preservedUnknowns: z.record(z.string(), z.unknown()).default({}),
  /** Limitations encountered during migration. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type MigrationRecord = z.infer<typeof MigrationRecordSchema>;

export const migrationRecordSchema = MigrationRecordSchema;
