// packages/contracts/src/work/contract-relationship.ts
//
// Universal work orchestration — revision-bound contract relationship (D5-CAT-02).
//
// A producer/consumer (or depends-on) relationship between two components,
// bound to an exact revision via RevisionEvidence. Unknown or stale
// relationships are rejected by the core validator.

import { z } from 'zod';
import { RevisionEvidenceSchema } from './repository-catalog.js';

const SCHEMA_VERSION = 1 as const;

export const ContractRelationshipTypeSchema = z.enum(['consumes', 'produces', 'depends-on']);
export type ContractRelationshipType = z.infer<typeof ContractRelationshipTypeSchema>;

export const ContractRelationshipEvidenceSchema = z.strictObject({
  /** File carrying the relationship evidence. */
  file: z.string().min(1),
  /** Commit SHA the evidence was read at (must match revision.commitSha). */
  commitSha: z.string().min(1),
  /** Provenance note (pin, registry entry, etc.). */
  provenance: z.string().min(1).optional(),
});
export type ContractRelationshipEvidence = z.infer<typeof ContractRelationshipEvidenceSchema>;

export const ContractRelationshipSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Source component id. */
  from: z.string().min(1),
  /** Target component id. */
  to: z.string().min(1),
  /** Relationship type. */
  type: ContractRelationshipTypeSchema,
  /** Evidence for the relationship. */
  evidence: ContractRelationshipEvidenceSchema,
  /** Revision evidence binding both components. */
  revision: RevisionEvidenceSchema,
  /** Limitations encountered. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ContractRelationship = z.infer<typeof ContractRelationshipSchema>;

export const contractRelationshipSchema = ContractRelationshipSchema;
export const contractRelationshipEvidenceSchema = ContractRelationshipEvidenceSchema;
export const contractRelationshipTypeSchema = ContractRelationshipTypeSchema;
