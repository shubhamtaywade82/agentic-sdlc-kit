// packages/contracts/src/work/repository-catalog.ts
//
// Universal work orchestration — repository catalog (ADR-0053 §7).
//
// The Software & Component Intelligence Catalog auto-discovers components,
// ownership, relationships, and capabilities across one or more repositories.

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

/** A component in the catalog. */
export const CatalogComponentSchema = z.strictObject({
  /** Unique identifier: `repo/package` or `repo`. */
  id: z.string().min(1),
  /** Human-readable name. */
  name: z.string().min(1),
  /** Repository this component belongs to. */
  repository: z.string().min(1),
  /** Technology stacks detected. */
  stacks: z.array(z.string().min(1)).default([]),
  /** Package manager. */
  packageManager: z.string().min(1).optional(),
  /** Entry points. */
  entryPoints: z.array(z.string().min(1)).default([]),
  /** Whether this is a library, app, service, or tool. */
  kind: z.enum(['library', 'application', 'service', 'tool', 'package']).default('package'),
  /** Owner or maintainer. */
  owner: z.string().min(1).optional(),
  /** Version, if known. */
  version: z.string().min(1).optional(),
});
export type CatalogComponent = z.infer<typeof CatalogComponentSchema>;

/** A relationship between two components. */
export const CatalogRelationshipSchema = z.strictObject({
  /** Source component ID. */
  from: z.string().min(1),
  /** Target component ID. */
  to: z.string().min(1),
  /** Relationship type. */
  type: z.enum(['depends-on', 'consumes', 'produces', 'implements', 'tests', 'owns']),
  /** Whether this is an internal or external dependency. */
  scope: z.enum(['internal', 'external']).default('internal'),
  /** Evidence for this relationship. */
  evidence: z.string().min(1).optional(),
});
export type CatalogRelationship = z.infer<typeof CatalogRelationshipSchema>;

/** The full repository catalog. */
export const RepositoryCatalogSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** When this catalog was generated. */
  generatedAt: z.string().min(1),
  /** Root directory scanned. */
  rootPath: z.string().min(1),
  /** All discovered components. */
  components: z.array(CatalogComponentSchema).default([]),
  /** All discovered relationships. */
  relationships: z.array(CatalogRelationshipSchema).default([]),
  /** Limitations: what could not be discovered. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type RepositoryCatalog = z.infer<typeof RepositoryCatalogSchema>;

export const repositoryCatalogSchema = RepositoryCatalogSchema;
export const catalogComponentSchema = CatalogComponentSchema;
export const catalogRelationshipSchema = CatalogRelationshipSchema;
