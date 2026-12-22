// packages/contracts/src/control-plane/schemas.ts
//
// Control-plane CT-02/CT-06 — shared schemas every control-plane
// repository exchanges (PROGRAM §4).
//
// `verification-plan/1` is what the kit's planner produces and ci-agent
// executes verbatim (plan produced == plan executed is the parity proof).
// `run-result/1` is what an executor emits; the kit stamps evidence from
// it. `finding/1`, `approval/1`, and `task-impact-report/1` complete the
// cross-repo surface.
//
// Names deliberately avoid the program's brand: `Finding`, `Approval`
// and `Severity` already exist in sibling contracts modules, so the
// control-plane variants carry their domain meaning instead.

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

/** CT-03: risk bands (SPEC §12) and finding severities. */
export const RiskBandSchema = z.enum(['R0', 'R1', 'R2', 'R3', 'R4']);
export type RiskBand = z.infer<typeof RiskBandSchema>;

/** Release readiness verdicts (SPEC §10.3): GO / CONDITIONAL_GO / NO_GO. */
export const RELEASE_READINESS_VERDICTS = ['GO', 'CONDITIONAL_GO', 'NO_GO'] as const;
export const ReleaseReadinessVerdictSchema = z.enum(RELEASE_READINESS_VERDICTS);
export type ReleaseReadinessVerdict = z.infer<typeof ReleaseReadinessVerdictSchema>;

export const AuditFindingSeveritySchema = z.enum(['P0', 'P1', 'P2', 'P3']);
export type AuditFindingSeverity = z.infer<typeof AuditFindingSeveritySchema>;

/** Discovery-grade provenance only; never emitted as evidence records. */
export const ProvenanceKindSchema = z.enum([
  'rails_metadata',
  'source_reference',
  'static_analysis',
  'runtime_observation',
]);
export const ProvenanceConfidenceSchema = z.enum(['explicit', 'inferred', 'observed']);

const timestamp = z.string().min(1);
export const identifier = z.string().min(1);

export const PlanCheckSchema = z.object({
  id: identifier,
  argv: z.array(z.string().min(1)).min(1),
  cwd: z.string().min(1),
  /** Ladder category (§9.2); `manual` is recorded distinctly from automated PASS. */
  category: z.string().min(1).optional(),
  relevant_paths: z.array(z.string().min(1)).default([]),
  required: z.boolean().default(true),
  timeout_ms: z.number().int().positive(),
});
export type PlanCheck = z.infer<typeof PlanCheckSchema>;

/** CT-06: ordered checks the executor runs exactly as planned. */
export const VerificationPlanSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id: identifier,
  taskId: identifier,
  checks: z.array(PlanCheckSchema).min(1),
});
export type VerificationPlan = z.infer<typeof VerificationPlanSchema>;

export const FileHashSchema = z.object({
  path: z.string().min(1),
  hash: z.string().min(1),
});
export type FileHash = z.infer<typeof FileHashSchema>;

/** CT-06: what one executed check reports back for evidence stamping. */
export const RunResultSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  check_id: identifier,
  exit_code: z.number().int().nullable(),
  head_sha: z.string().min(1),
  file_hashes: z.array(FileHashSchema).default([]),
  started_at: timestamp,
  completed_at: timestamp,
  output_ref: z.string().min(1),
});
export type RunResult = z.infer<typeof RunResultSchema>;

const ProvenanceSchema = z.object({
  kind: ProvenanceKindSchema,
  confidence: ProvenanceConfidenceSchema,
});

/** CT-02: discovery output feeding verification planning and risk hints. */
export const TaskImpactReportSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  taskId: identifier,
  stack: z.string().min(1),
  impact_paths: z.array(z.string().min(1)).default([]),
  risk: RiskBandSchema,
  risk_hints: z.array(z.string().min(1)).default([]),
  provenance: z.array(ProvenanceSchema).default([]),
});
export type TaskImpactReport = z.infer<typeof TaskImpactReportSchema>;

/** CT-02: a review or audit finding, severities per SPEC. */
export const AuditFindingSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id: identifier,
  severity: AuditFindingSeveritySchema,
  category: z.string().min(1),
  message: z.string().min(1),
  path: z.string().min(1).optional(),
  line: z.number().int().positive().optional(),
  remediation: z.string().min(1).optional(),
});
export type AuditFinding = z.infer<typeof AuditFindingSchema>;

/** CT-02: a recorded human/policy approval decision. */
export const ApprovalDecisionSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id: identifier,
  kind: z.string().min(1),
  ref: identifier,
  actor: z.object({ kind: z.enum(['human', 'agent']), id: z.string().min(1) }),
  decidedAt: timestamp,
  decision: z.enum(['approved', 'rejected']),
});
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;
