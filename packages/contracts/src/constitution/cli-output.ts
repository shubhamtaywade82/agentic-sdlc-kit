// packages/contracts/src/constitution/cli-output.ts
//
// JSON output contracts for `kit rules explain` and `kit rules baseline`
// (ADR-0023, platform roadmap Phase 1). The CLI and MCP share these shapes.

import { z } from 'zod';
import { BaselineEntrySchema, EngineeringRuleSchema } from './rule.js';

export const CommitRefSchema = z.object({
  sha: z.string().regex(/^[0-9a-f]{40}$/),
  author: z.string(),
  date: z.string().min(1),
  subject: z.string(),
});
export type CommitRef = z.infer<typeof CommitRefSchema>;

export const RuleExplanationSchema = z.object({
  schemaVersion: z.literal(1),
  ruleId: z.string().min(1),
  file: z.string().min(1),
  rule: EngineeringRuleSchema,
  // Null when the rule file has no committed history (uncommitted, or not a git repository).
  introducedIn: CommitRefSchema.nullable(),
  lastChangedIn: CommitRefSchema.nullable(),
  // Repository files the rule's scope matches now.
  matchedFiles: z.number().int().nonnegative(),
});
export type RuleExplanation = z.infer<typeof RuleExplanationSchema>;

export const BaselineChangeSchema = z.object({
  before: BaselineEntrySchema,
  after: BaselineEntrySchema,
});

export const BaselineDiffSchema = z.object({
  schemaVersion: z.literal(1),
  // Added entries loosen the gate and need an explicit --accept.
  added: z.array(BaselineEntrySchema),
  // Removed entries tighten the gate.
  removed: z.array(BaselineEntrySchema),
  changed: z.array(BaselineChangeSchema),
  accepted: z.boolean(),
});
export type BaselineDiff = z.infer<typeof BaselineDiffSchema>;
