// packages/contracts/src/work/stale-catalog.ts
//
// Universal work orchestration — stale catalog detection (D5-CAT-04).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const CatalogStalenessSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Whether the catalog is stale relative to the repository. */
  stale: z.boolean(),
  /** Reasons the catalog is considered stale. */
  reasons: z.array(z.string().min(1)).default([]),
  /** HEAD commit recorded in the catalog's revision evidence, if any. */
  recordedHeadSha: z.string().min(1).optional(),
  /** Current HEAD commit of the repository. */
  currentHeadSha: z.string().min(1),
  /** Tree fingerprint recorded, if any. */
  recordedTreeFingerprint: z.string().min(1).optional(),
  /** Current tree fingerprint of the repository. */
  currentTreeFingerprint: z.string().min(1),
  /** Whether the working tree is currently dirty. */
  dirty: z.boolean().optional(),
});
export type CatalogStaleness = z.infer<typeof CatalogStalenessSchema>;

export const catalogStalenessSchema = CatalogStalenessSchema;
