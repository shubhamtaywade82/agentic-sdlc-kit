// packages/contracts/src/work/capability-descriptor.ts
//
// Universal work model — CT-15: capability discovery.
//
// `CapabilityDescriptor` is the machine-readable declaration of what a
// skill, tool, agent, code-intelligence provider, or execution engine can
// do. The capability resolver uses these descriptors to select the right
// capabilities for a work request.

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

/** What a capability can do — the intents it supports. */
export const CapabilityIntentSchema = z.strictObject({
  /** Work kinds this capability is relevant for. */
  workKinds: z.array(z.string().min(1)).default([]),
  /** Task types within work kinds. */
  taskTypes: z.array(z.string().min(1)).default([]),
});
export type CapabilityIntent = z.infer<typeof CapabilityIntentSchema>;

/** Stack/technology compatibility. */
export const CapabilityStackSchema = z.strictObject({
  /** Supported stacks (node-typescript, ruby-rails, react, etc.). */
  stacks: z.array(z.string().min(1)).default([]),
  /** Required frameworks or tools. */
  requires: z.array(z.string().min(1)).default([]),
});
export type CapabilityStack = z.infer<typeof CapabilityStackSchema>;

/** Input/output contract. */
export const CapabilityIOContractSchema = z.strictObject({
  /** What the capability consumes. */
  inputs: z.array(z.string().min(1)).default([]),
  /** What the capability produces. */
  outputs: z.array(z.string().min(1)).default([]),
});
export type CapabilityIOContract = z.infer<typeof CapabilityIOContractSchema>;

/** Permission scope. */
export const CapabilityPermissionSchema = z.strictObject({
  /** Filesystem read scope. */
  filesystemRead: z.array(z.string()).default(['none']),
  /** Filesystem write scope. */
  filesystemWrite: z.array(z.string()).default(['none']),
  /** Whether process execution is allowed. */
  processExecution: z.boolean().default(false),
  /** Whether network access is allowed. */
  networkAccess: z.boolean().default(false),
});
export type CapabilityPermission = z.infer<typeof CapabilityPermissionSchema>;

/** Trust level. */
export const CAPABILITY_TRUST_LEVELS = ['reviewed', 'trusted', 'unreviewed'] as const;
export const CapabilityTrustLevelSchema = z.enum(CAPABILITY_TRUST_LEVELS);
export type CapabilityTrustLevel = z.infer<typeof CapabilityTrustLevelSchema>;

/** Evidence a capability can produce. */
export const CapabilityEvidenceSchema = z.strictObject({
  /** What this capability can prove (source-location, confidence, etc.). */
  required: z.array(z.string().min(1)).default([]),
  /** What it cannot prove (limitations). */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CapabilityEvidence = z.infer<typeof CapabilityEvidenceSchema>;

/** The machine-readable capability descriptor. */
export const CapabilityDescriptorSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Fully qualified ID: `agentic-rails-pack/rails-performance`, `kit/stop-gate`. */
  id: z.string().min(1),
  /** Semantic version. */
  version: z.string().min(1),
  /** What kind of capability this is. */
  kind: z.enum(['skill', 'command', 'tool', 'workflow', 'agent', 'code-intelligence', 'mcp-server']),
  /** Human-readable description. */
  description: z.string().min(1),
  /** What work this capability supports. */
  intent: CapabilityIntentSchema,
  /** Technology compatibility. */
  stack: CapabilityStackSchema,
  /** Input/output contract. */
  io: CapabilityIOContractSchema,
  /** Permission scope. */
  permissions: CapabilityPermissionSchema,
  /** Trust level. */
  trust: CapabilityTrustLevelSchema,
  /** Evidence this capability can produce. */
  evidence: CapabilityEvidenceSchema,
  /** Whether this capability is currently available. */
  available: z.boolean().default(true),
  /** Fallback capability ID when this is unavailable. */
  fallback: z.string().min(1).optional(),
  /** Provenance: origin repository, immutable SHA. */
  provenance: z
    .object({
      repository: z.string().min(1),
      commitSha: z.string().min(1).optional(),
    })
    .optional(),
  /** When this capability was last verified. */
  lastVerified: z.string().min(1).optional(),
});
export type CapabilityDescriptor = z.infer<typeof CapabilityDescriptorSchema>;

export const capabilityDescriptorSchema = CapabilityDescriptorSchema;
export const capabilityIntentSchema = CapabilityIntentSchema;
export const capabilityStackSchema = CapabilityStackSchema;
export const capabilityIOContractSchema = CapabilityIOContractSchema;
export const capabilityPermissionSchema = CapabilityPermissionSchema;
export const capabilityTrustLevelSchema = CapabilityTrustLevelSchema;
export const capabilityEvidenceSchema = CapabilityEvidenceSchema;
