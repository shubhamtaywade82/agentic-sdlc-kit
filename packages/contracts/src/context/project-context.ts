// packages/contracts/src/context/project-context.ts
//
// Task-scoped project context (platform roadmap Phase 3). Returned by
// `kit context --json`, `kit_project_context` over MCP, and consumed by the
// agentic-mods kit-bridge. It carries only what a task needs: applicable rules
// for the given files, patterns, decision titles and the last verification.

import { z } from 'zod';
import { EnforcementModeSchema, RuleStatusSchema } from '../constitution/rule.js';
import { GateStatusSchema } from '../constitution/result.js';

export const PROJECT_CONTEXT_SCHEMA_VERSION = 1 as const;

export const ContextRuleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  statement: z.string().min(1),
  status: RuleStatusSchema,
  mode: EnforcementModeSchema,
  matchedFiles: z.array(z.string()),
});

export const ContextPatternSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  problem: z.string().min(1),
});

export const ContextDecisionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  path: z.string().min(1),
});

export const ContextVerificationSchema = z.object({
  runId: z.string().min(1),
  status: z.enum(['passed', 'failed', 'blocked']),
  recordedAt: z.string().min(1),
  checks: z.array(z.object({ id: z.string().min(1), status: z.string().min(1) })),
});

export const ProjectContextSchema = z.object({
  schemaVersion: z.literal(PROJECT_CONTEXT_SCHEMA_VERSION),
  project: z.object({ name: z.string().min(1), stacks: z.array(z.string()) }),
  constitution: z.object({
    present: z.boolean(),
    // Mirrors constitution.required in project.yml. When true, an unavailable or
    // failing constitution must never be reported as passing.
    required: z.boolean(),
    ruleCount: z.number().int().nonnegative(),
    // Null when no files were given, or no constitution exists: the gate was not evaluated.
    gate: GateStatusSchema.nullable(),
  }),
  // The files this context was computed for. Empty means no task-scoped rules.
  files: z.array(z.string()),
  rules: z.array(ContextRuleSchema),
  patterns: z.array(ContextPatternSchema),
  decisions: z.array(ContextDecisionSchema),
  // Null when no verification has been recorded in this checkout.
  verification: ContextVerificationSchema.nullable(),
  notes: z.array(z.string()),
});
export type ProjectContext = z.infer<typeof ProjectContextSchema>;
