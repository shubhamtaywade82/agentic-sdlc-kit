// packages/contracts/src/agent/external-mcp.ts
//
// Contracts for external MCP servers that the kit consumes (the client side,
// ADR-0029). The kit orchestrates: a server is a source of tool calls, and the
// kit grants only the tools a project names, each mapped to one capability
// (ADR-0020). A server's own annotations (readOnlyHint, destructiveHint) are
// never grants.
//
// Execution records hold identifiers, hashes and reason codes. They never hold
// arguments, tool output, environment values or error text, because a tool's
// output is untrusted and may contain credentials.

import { z } from 'zod';
import { AgentCapabilitySchema } from './capability.js';

export const EXTERNAL_MCP_CONFIG_VERSION = 1 as const;

const ServerIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, 'lowercase letters, digits and hyphens, starting with a letter');

const EnvNameSchema = z.string().regex(/^[A-Z_][A-Z0-9_]*$/, 'an environment variable name');

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'a SHA-256 hex digest');

// Only a strict ISO 8601 instant with an explicit offset. Date.parse also reads forms such as
// 'March 5, 2026', and it reads a space-separated time as local time, so the same approval would
// expire at different moments on different machines.
const IsoDateSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
    'an ISO 8601 instant with an explicit Z or offset',
  )
  .refine((s) => !Number.isNaN(Date.parse(s)), 'an ISO 8601 instant with an explicit Z or offset');

export const ExternalMcpToolGrantSchema = z
  .object({
    name: z.string().min(1).max(128),
    capability: AgentCapabilitySchema,
  })
  .strict();
export type ExternalMcpToolGrant = z.infer<typeof ExternalMcpToolGrantSchema>;

export const ExternalMcpServerSchema = z
  .object({
    id: ServerIdSchema,
    enabled: z.boolean().default(true),
    // Spawned directly, never through a shell: `command` is one executable.
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    // Host environment variables the server may receive, by name. The child also gets the
    // SDK's default set (HOME, PATH, SHELL, TERM), which a stdio server needs to start.
    // Nothing else from the environment is passed.
    envAllowlist: z.array(EnvNameSchema).default([]),
    // 'legacy' avoids the extra short-lived probe process that 'auto' starts over stdio.
    protocol: z.enum(['legacy', 'auto']).default('legacy'),
    // Bounds each step on its own: connecting, listing tools, and calling the tool. A call's
    // worst case is therefore about three times this value.
    timeoutMs: z.number().int().min(100).max(120_000).default(30_000),
    maxInputBytes: z.number().int().min(1).max(1_048_576).default(16_384),
    maxOutputBytes: z.number().int().min(1).max(4_194_304).default(65_536),
    tools: z.array(ExternalMcpToolGrantSchema).min(1),
  })
  .strict();
export type ExternalMcpServer = z.infer<typeof ExternalMcpServerSchema>;

export const ExternalMcpConfigSchema = z
  .object({
    schemaVersion: z.literal(EXTERNAL_MCP_CONFIG_VERSION),
    servers: z.array(ExternalMcpServerSchema),
  })
  .strict();
export type ExternalMcpConfig = z.infer<typeof ExternalMcpConfigSchema>;

/**
 * A human's approval of exactly one call: one tool on one server, with one set of
 * arguments (`inputHash`, the digest of the canonical arguments), before `expiresAt`.
 * An approval is spent when its `started` record is written, which is before the server is
 * contacted. A call that then fails, even before the tool runs, still spends it, so a retry
 * needs a new approval. This is deliberate: once a server has been contacted, the kit cannot
 * know what it did, so the approver decides again.
 */
export const ExternalMcpApprovalSchema = z
  .object({
    serverId: ServerIdSchema,
    tool: z.string().min(1).max(128),
    inputHash: Sha256Schema,
    approver: z.string().min(1),
    rationale: z.string().min(1).max(500),
    expiresAt: IsoDateSchema,
  })
  .strict();
export type ExternalMcpApproval = z.infer<typeof ExternalMcpApprovalSchema>;

export const ExternalExecutionStatusSchema = z.enum([
  'started',
  'success',
  'failed',
  'denied',
  'timeout',
  'needs_approval',
]);
export type ExternalExecutionStatus = z.infer<typeof ExternalExecutionStatusSchema>;

export const ExternalExecutionReasonSchema = z.enum([
  'config_invalid',
  'unknown_server',
  'server_disabled',
  'not_granted',
  'tool_unavailable',
  'listing_invalid',
  'approval_required',
  'approval_invalid',
  'approval_expired',
  'approval_reused',
  'ledger_locked',
  'protocol_error',
  'internal_error',
  'input_too_large',
  'input_invalid',
  'start_failed',
  'tool_error',
  'result_malformed',
  'output_too_large',
  'timeout',
  'record_failed',
]);
export type ExternalExecutionReason = z.infer<typeof ExternalExecutionReasonSchema>;

/**
 * One append-only execution record. A call that runs writes two records with the
 * same executionId: `started` before the server is contacted, then the outcome.
 * A call that is refused writes one record. No record is written from memory alone.
 */
export const ExternalMcpExecutionSchema = z
  .object({
    executionId: z.string().min(1).max(64),
    ts: z.string().min(1),
    workflowId: z.string().min(1).max(128).optional(),
    serverId: z.string().min(1).max(64),
    toolName: z.string().min(1).max(128),
    status: ExternalExecutionStatusSchema,
    reason: ExternalExecutionReasonSchema.optional(),
    capabilityGranted: AgentCapabilitySchema.optional(),
    // Hash of the server's configuration entry, so a record names the policy it ran under.
    policyHash: Sha256Schema,
    inputHash: Sha256Schema,
    // Digest of the approval that authorised this call, when one did. A ledger entry can
    // therefore prove an approval existed and was spent.
    approvalDigest: Sha256Schema.optional(),
    outputHash: Sha256Schema.optional(),
    durationMs: z.number().int().nonnegative().optional(),
  })
  .strict();
export type ExternalMcpExecution = z.infer<typeof ExternalMcpExecutionSchema>;
