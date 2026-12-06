// packages/contracts/src/learning/knowledge-bundle.ts
//
// The local knowledge bundle (ADR-0027, amended for issue #50): a file of graduated engineering memory
// entries with a SHA-256 digest over their canonical form. It is written and read locally; nothing is
// transported. The digest covers every entry, so an edited or truncated bundle is refused as a whole.

import { z } from 'zod';
import { EngineeringMemoryEntrySchema } from './engineering-memory.js';

export const KNOWLEDGE_BUNDLE_SCHEMA_VERSION = 1 as const;
export const KNOWLEDGE_BUNDLE_MAX_ENTRIES = 1000;
/** A namespace is a short kebab-case name: it is also a directory name, so it is strictly bounded. */
export const KNOWLEDGE_NAMESPACE = /^[a-z][a-z0-9-]{1,40}$/;

export const KnowledgeBundleSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_BUNDLE_SCHEMA_VERSION),
    namespace: z.string().regex(KNOWLEDGE_NAMESPACE, 'namespace must be a short kebab-case name'),
    createdAt: z.string().datetime(),
    digest: z.string().regex(/^[a-f0-9]{64}$/, 'digest must be a SHA-256 hex digest'),
    entries: z.array(EngineeringMemoryEntrySchema).max(KNOWLEDGE_BUNDLE_MAX_ENTRIES),
  })
  .strict();
export type KnowledgeBundle = z.infer<typeof KnowledgeBundleSchema>;
