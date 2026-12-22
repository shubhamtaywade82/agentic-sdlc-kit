// packages/contracts/src/work/memory-contract.ts
//
// Shared memory contract (ADR-0053 §7).
//
// The Kit owns governance authority; agent-memory-kit owns shared durable
// memory. This contract defines how the Kit queries, commits, and references
// memory — without coupling to any specific memory implementation.
//
// The MemoryPort (control-plane/ports.ts) is the host-supplied interface.
// This module adds the Kit's work-specific memory shapes: how memory is
// queried during work, what gets committed, and how it is referenced.

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;
const identifier = z.string().min(1);

/** How memory is queried during work. */
export const MemoryQuerySchema = z.strictObject({
  /** The search query (natural language or keywords). */
  query: z.string().min(1),
  /** Namespace for scoping (e.g., project, component, team). */
  namespace: z.string().min(1).optional(),
  /** Maximum number of results. */
  limit: z.number().int().positive().default(10),
  /** Filter by memory type. */
  types: z
    .array(z.enum(['lesson', 'decision', 'observation', 'pattern', 'preference']))
    .default([]),
});
export type MemoryQueryContract = z.infer<typeof MemoryQuerySchema>;

/** What the Kit commits to memory after verified work. */
export const MemoryCommitSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** The work request that produced this memory. */
  requestId: identifier,
  /** The memory type. */
  type: z.enum(['lesson', 'decision', 'observation', 'pattern', 'preference']),
  /** Title — short, searchable. */
  title: z.string().min(1).max(200),
  /** Narrative — what happened and why. */
  narrative: z.string().min(1),
  /** Key facts extracted. */
  facts: z.array(z.string().min(1)).default([]),
  /** Files touched. */
  files: z.array(z.string().min(1)).default([]),
  /** Confidence: verified (Kit-approved) or pending. */
  confidence: z.enum(['verified', 'pending']).default('pending'),
  /** When this was committed. */
  committedAt: z.string().min(1),
});
export type MemoryCommit = z.infer<typeof MemoryCommitSchema>;

/** A reference to a memory record in WorkContext. */
export const MemoryReferenceSchema = z.strictObject({
  id: identifier,
  type: z.enum(['lesson', 'decision', 'observation', 'pattern', 'preference']),
  title: z.string().min(1),
  source: z.string().min(1),
  relevance: z.string().min(1),
});
export type MemoryReferenceContract = z.infer<typeof MemoryReferenceSchema>;

export const memoryQueryContractSchema = MemoryQuerySchema;
export const memoryCommitSchema = MemoryCommitSchema;
export const memoryReferenceContractSchema = MemoryReferenceSchema;
