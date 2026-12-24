// packages/contracts/src/work/work-context.ts
//
// Universal work model — CT-12: work context.
//
// `WorkContext` is the shared representation of what is happening.
// It aggregates repository state, existing artifacts, project standards,
// architecture context, relevant memory, selected capabilities, current
// progress, and limitations. All components read from it; none mutate it
// directly — the orchestrator writes it.

import { z } from 'zod';
import { identifier } from '../control-plane/schemas.js';

const SCHEMA_VERSION = 1 as const;

const timestamp = z.string().min(1);

/** A snapshot of repository state at a point in time. */
export const WorkRepositorySnapshotSchema = z.strictObject({
  name: z.string().min(1),
  path: z.string().min(1),
  branch: z.string().min(1),
  headSha: z.string().min(1),
  dirty: z.boolean(),
  activeRuns: z.array(z.string()).default([]),
  /** Fingerprint of the working tree at this moment. */
  treeFingerprint: z.string().min(1),
  /** Detected stacks/frameworks (node-typescript, ruby-rails, etc.). */
  stacks: z.array(z.string().min(1)).default([]),
  /** Detected conventions (lint, format, test runner, etc.). */
  conventions: z.array(z.string().min(1)).default([]),
});
export type WorkRepositorySnapshot = z.infer<typeof WorkRepositorySnapshotSchema>;

/** A reference to an existing artifact in the repository. */
export const ArtifactReferenceSchema = z.strictObject({
  id: identifier,
  type: z.enum([
    'spec',
    'plan',
    'adr',
    'test',
    'source',
    'config',
    'migration',
    'review',
    'evidence',
    'lesson',
  ]),
  path: z.string().min(1),
  repository: z.string().min(1),
  /** Last-known content hash for staleness detection. */
  contentHash: z.string().min(1).optional(),
});
export type ArtifactReference = z.infer<typeof ArtifactReferenceSchema>;

/** A reference to a project standard or convention. */
export const StandardReferenceSchema = z.strictObject({
  id: identifier,
  name: z.string().min(1),
  type: z.enum(['lint', 'format', 'test', 'architecture', 'security', 'performance']),
  source: z.string().min(1), // file path or package
  enforced: z.boolean().default(false),
});
export type StandardReference = z.infer<typeof StandardReferenceSchema>;

/** A reference to architecture context. */
export const ArchitectureReferenceSchema = z.strictObject({
  id: identifier,
  type: z.enum(['component-map', 'api-contract', 'data-model', 'security-design', 'operational-design']),
  path: z.string().min(1),
  repository: z.string().min(1),
  summary: z.string().min(1),
});
export type ArchitectureReference = z.infer<typeof ArchitectureReferenceSchema>;

/** A reference to a relevant memory record. */
export const MemoryReferenceSchema = z.strictObject({
  id: identifier,
  type: z.enum(['lesson', 'decision', 'observation', 'pattern', 'preference']),
  title: z.string().min(1),
  source: z.string().min(1), // file path or memory system
  relevance: z.string().min(1), // why this memory matters for this work
});
export type MemoryReference = z.infer<typeof MemoryReferenceSchema>;

/** A reference to a selected capability. */
export const CapabilityReferenceSchema = z.strictObject({
  id: z.string().min(1),
  source: z.enum(['skill-pack', 'kit', 'ecosystem', 'mod']),
  kind: z.enum(['skill', 'command', 'tool', 'workflow', 'agent']),
  reason: z.string().min(1),
  available: z.boolean(),
});
export type CapabilityReference = z.infer<typeof CapabilityReferenceSchema>;

/** Every status a piece of work can be in; WorkOutcome statuses are a subset. */
export const WORK_PROGRESS_STATUSES = [
  'proposed',
  'ready',
  'active',
  'waiting',
  'partially-completed',
  'completed',
  'abandoned',
  'failed',
] as const;

/** Current progress of the work. */
export const WorkProgressSchema = z.strictObject({
  status: z.enum(WORK_PROGRESS_STATUSES),
  tasksCompleted: z.number().int().min(0).default(0),
  tasksTotal: z.number().int().min(0).default(0),
  /** Last step that completed successfully. */
  lastCompletedStep: z.string().optional(),
  /** Current step in progress, if any. */
  currentStep: z.string().optional(),
});
export type WorkProgress = z.infer<typeof WorkProgressSchema>;

/** A limitation discovered in the context — what the environment
 *  could not see or rely on. */
export const ContextLimitationSchema = z.strictObject({
  id: identifier,
  type: z.enum([
    'missing-pack',
    'unbuilt-integration',
    'missing-artifact',
    'unavailable-capability',
    'unverified-memory',
    'incomplete-context',
  ]),
  description: z.string().min(1),
  impact: z.enum(['none', 'minor', 'moderate', 'severe']),
  /** Whether graceful degradation is possible. */
  degradable: z.boolean().default(true),
});
export type ContextLimitation = z.infer<typeof ContextLimitationSchema>;

/** Shared representation of what is happening — the universal work context. */
export const WorkContextSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** The request this context belongs to. */
  requestId: identifier,
  /** Repository state discovered for this work. */
  repositories: z.array(WorkRepositorySnapshotSchema).min(1),
  /** Existing artifacts found in the repository. */
  existingArtifacts: z.array(ArtifactReferenceSchema).default([]),
  /** Project standards and conventions. */
  projectStandards: z.array(StandardReferenceSchema).default([]),
  /** Architecture context discovered. */
  architectureContext: z.array(ArchitectureReferenceSchema).default([]),
  /** Relevant memory records. */
  relevantMemory: z.array(MemoryReferenceSchema).default([]),
  /** Capabilities selected for this work. */
  selectedCapabilities: z.array(CapabilityReferenceSchema).default([]),
  /** Current progress. */
  currentProgress: WorkProgressSchema,
  /** Limitations discovered — what could not be seen or relied on. */
  limitations: z.array(ContextLimitationSchema).default([]),
  /** When this context was last updated. */
  updatedAt: timestamp,
});
export type WorkContext = z.infer<typeof WorkContextSchema>;

export const workContextSchema = WorkContextSchema;
