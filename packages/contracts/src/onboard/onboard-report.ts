// packages/contracts/src/onboard/onboard-report.ts
//
// Output of `kit onboard --dry-run` (ADR-0023 §7). The report lists what the
// repository already declares: lint and formatter settings, type options,
// agent instructions, ownership, and decision records. Every candidate is a
// proposal with a source reference. None becomes a rule without review.
//
// `filesWritten` is the literal 0. A dry run cannot record a write.

import { z } from 'zod';

export const ONBOARD_REPORT_SCHEMA_VERSION = 1 as const;

export const DeclaredSourceKindSchema = z.enum([
  'agent-instruction',
  'lint-config',
  'formatter-config',
  'type-config',
  'ownership',
  'tooling-config',
]);
export type DeclaredSourceKind = z.infer<typeof DeclaredSourceKindSchema>;

export const DeclaredSourceSchema = z.object({
  kind: DeclaredSourceKindSchema,
  path: z.string().min(1),
  // false: the file exists but its rules were not extracted (e.g. code-based
  // configs, which are never executed). The note says why.
  parsed: z.boolean(),
  note: z.string().optional(),
});
export type DeclaredSource = z.infer<typeof DeclaredSourceSchema>;

export const CandidateStandardSchema = z.object({
  // Stable across runs: derived from the source path and the statement.
  id: z.string().min(1),
  kind: DeclaredSourceKindSchema,
  statement: z.string().min(1),
  source: z.object({
    path: z.string().min(1),
    line: z.number().int().positive().optional(),
  }),
  status: z.literal('proposed'),
});
export type CandidateStandard = z.infer<typeof CandidateStandardSchema>;

export const DecisionRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  path: z.string().min(1),
});
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

export const DeclarationConflictSchema = z.object({
  kind: z.enum(['multiple-config-files', 'duplicate-statement']),
  // The tool whose configuration conflicts, or 'declared-standards' for prose.
  subject: z.string().min(1),
  paths: z.array(z.string().min(1)).min(1),
  detail: z.string().min(1),
});
export type DeclarationConflict = z.infer<typeof DeclarationConflictSchema>;

export const MissingToolSchema = z.object({
  tool: z.string().min(1),
  // The configuration file that names the tool.
  declaredIn: z.string().min(1),
});
export type MissingTool = z.infer<typeof MissingToolSchema>;

export const OnboardNoteSchema = z.object({
  severity: z.enum(['info', 'warning']),
  message: z.string().min(1),
});
export type OnboardNote = z.infer<typeof OnboardNoteSchema>;

export const OnboardReportSchema = z.object({
  schemaVersion: z.literal(ONBOARD_REPORT_SCHEMA_VERSION),
  mode: z.literal('dry-run'),
  filesWritten: z.literal(0),
  // HEAD commit at the time of the scan, or null outside a git repository.
  revision: z.string().regex(/^([0-9a-f]{40})?$/).nullable(),
  stacks: z.array(z.string()),
  packageManagers: z.array(z.string()),
  testFrameworks: z.array(z.string()),
  hasCi: z.boolean(),
  sources: z.array(DeclaredSourceSchema),
  candidates: z.array(CandidateStandardSchema),
  decisions: z.array(DecisionRecordSchema),
  notes: z.array(OnboardNoteSchema),
  // Defaults keep reports written before these fields existed valid.
  conflicts: z.array(DeclarationConflictSchema).default([]),
  // Tools that the configuration names but that are not installed. Depends on
  // the machine running the dry run, and the report says so.
  missingTools: z.array(MissingToolSchema).default([]),
});
export type OnboardReport = z.infer<typeof OnboardReportSchema>;

// Result of `kit onboard` (write mode). A write is pinned to a git revision so
// the adoption point is auditable. Rules are only added, never overwritten.
export const OnboardWriteResultSchema = z.object({
  schemaVersion: z.literal(ONBOARD_REPORT_SCHEMA_VERSION),
  mode: z.literal('write'),
  revision: z.string().regex(/^[0-9a-f]{40}$/),
  rulesWritten: z.array(z.string().min(1)),
  // Candidates that already have a proposed rule from an earlier run.
  rulesAlreadyProposed: z.array(z.string().min(1)),
  // Proposed rules whose candidate no longer appears in the sources. They are
  // left in place for a human to retire.
  staleProposals: z.array(z.string().min(1)),
  baseline: z.object({
    status: z.enum(['written', 'kept-existing']),
    entries: z.number().int().nonnegative(),
  }),
});
export type OnboardWriteResult = z.infer<typeof OnboardWriteResultSchema>;
