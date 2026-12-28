// packages/contracts/src/review/findings.ts
//
// First-class code review contracts: two-axis (standards vs specification)
// findings, deterministic scanner summaries, code-intelligence provenance,
// review run state, and review report schemas.

import { z } from 'zod';
import { isRepoRelativePath } from '../constitution/rule.js';

export const REVIEW_SCHEMA_VERSION = 1 as const;

export const ReviewSeveritySchema = z.enum(['P0', 'P1', 'P2', 'P3', 'Nit']);
export type ReviewSeverity = z.infer<typeof ReviewSeveritySchema>;

export const ReviewAxisSchema = z.enum(['standards', 'specification']);
export type ReviewAxis = z.infer<typeof ReviewAxisSchema>;

export const ReviewAdjudicationSchema = z.enum(['confirmed', 'hypothesis', 'rejected']);
export type ReviewAdjudication = z.infer<typeof ReviewAdjudicationSchema>;

// `fixed-pending-verify` is set by resolve; finalization promotes it to `fixed` only once a later
// collection records content that differs from the content it was fixed against.
export const ReviewDispositionSchema = z.enum(['open', 'fixed-pending-verify', 'fixed', 'waived']);
export type ReviewDisposition = z.infer<typeof ReviewDispositionSchema>;

export const ReviewClassificationSchema = z.enum([
  'security',
  'authorization',
  'authentication',
  'database',
  'migration',
  'performance',
  'correctness',
  'architecture',
  'testing',
  'reliability',
  'minimality',
  'style',
  'specification',
  'dependency',
  'zeitwerk',
]);
export type ReviewClassification = z.infer<typeof ReviewClassificationSchema>;

export const ReviewLocationSchema = z
  .object({
    path: z
      .string()
      .min(1)
      .refine(isRepoRelativePath, 'path must be repository-relative, without traversal'),
    line: z.number().int().positive().optional(),
    endLine: z.number().int().positive().optional(),
  })
  .strict();
export type ReviewLocation = z.infer<typeof ReviewLocationSchema>;

export const ReviewFindingSchema = z
  .object({
    id: z.string().regex(/^F-\d{3,}$/, 'finding id must match F-NNN'),
    severity: ReviewSeveritySchema,
    axis: ReviewAxisSchema,
    classification: ReviewClassificationSchema,
    adjudication: ReviewAdjudicationSchema,
    disposition: ReviewDispositionSchema,
    tool: z.string().min(1),
    ruleId: z.string().min(1).optional(),
    location: ReviewLocationSchema,
    title: z.string().min(1).max(200),
    scenario: z.string().min(1),
    impact: z.string().min(1),
    violatedContract: z.string().min(1).optional(),
    evidence: z.string().min(1),
    evidenceRefs: z.array(z.string().min(1)).default([]),
    action: z.string().min(1),
    waiverReason: z.string().min(5).optional(),
    /** `automatic`: the kit waived it on cited evidence in autonomous mode (ADR-0062). */
    waivedBy: z.enum(['human', 'agent', 'automatic']).optional(),
    fixedAtFingerprint: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((finding, ctx) => {
    if (finding.disposition === 'fixed-pending-verify' && finding.fixedAtFingerprint === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fixedAtFingerprint'],
        message: 'a pending fix must record the fingerprint it was made against',
      });
    }
    if (finding.disposition !== 'waived') return;
    if (!finding.waiverReason || finding.waiverReason.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['waiverReason'],
        message: 'waived findings require a waiverReason of at least 5 characters',
      });
    }
    if (!finding.waivedBy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['waivedBy'],
        message: 'waived findings must record waivedBy',
      });
    }
  });
export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;

export const ScannerRunSummarySchema = z
  .object({
    scannerId: z.string().min(1),
    status: z.enum(['passed', 'failed', 'warn', 'skipped', 'not_applicable']),
    findingCount: z.number().int().nonnegative(),
    command: z.array(z.string().min(1)).optional(),
    durationMs: z.number().nonnegative().optional(),
    reason: z.string().optional(),
    /**
     * A required scanner that ends `failed` or `skipped` blocks verification. Absent means required:
     * a legacy run is treated as required, so the gate fails closed.
     */
    required: z.boolean().optional(),
  })
  .strict();
export type ScannerRunSummary = z.infer<typeof ScannerRunSummarySchema>;

export const CodeIntelProvenanceSchema = z
  .object({
    providerId: z.string().min(1),
    schemaVersion: z.string().min(1),
    revision: z.string().min(1),
    truncated: z.boolean(),
    unverifiedNotes: z.array(z.string()),
  })
  .strict();
export type CodeIntelProvenance = z.infer<typeof CodeIntelProvenanceSchema>;

export const ReviewCiCheckSchema = z
  .object({
    name: z.string().min(1),
    status: z.enum(['passed', 'failed', 'skipped']),
    revision: z.string().min(1),
    url: z.string().min(1).optional(),
  })
  .strict();
export type ReviewCiCheck = z.infer<typeof ReviewCiCheckSchema>;

/** CI evidence recorded for a review; every check carries the revision it ran against. */
export const ReviewCiEvidenceSchema = z
  .object({
    provider: z.string().min(1),
    observedAt: z.string().min(1),
    checks: z.array(ReviewCiCheckSchema),
  })
  .strict();
export type ReviewCiEvidence = z.infer<typeof ReviewCiEvidenceSchema>;

export const ReviewStageSchema = z.enum([
  'collect',
  'analyze',
  'resolve',
  'verify',
  'completed',
]);
export type ReviewStage = z.infer<typeof ReviewStageSchema>;

export const ReviewRunStateSchema = z
  .object({
    schemaVersion: z.literal(REVIEW_SCHEMA_VERSION),
    runId: z.string().min(1),
    stage: ReviewStageSchema,
    baseRef: z.string().min(1),
    headRef: z.string().min(1),
    revision: z.string().min(1),
    files: z.array(z.string().min(1)),
    specPath: z.string().min(1).optional(),
    standardsAssessment: z.string().min(1).optional(),
    specificationAssessment: z.string().min(1).optional(),
    scannerRuns: z.array(ScannerRunSummarySchema).default([]),
    codeIntelProvenance: CodeIntelProvenanceSchema.optional(),
    ciEvidence: ReviewCiEvidenceSchema.optional(),
    /** Digest of the reviewed content relative to `revision`, recorded at collect (see review content-fingerprint). */
    contentFingerprint: z.string().min(1).optional(),
    findings: z.array(ReviewFindingSchema).default([]),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();
export type ReviewRunState = z.infer<typeof ReviewRunStateSchema>;

export const ReviewSummarySchema = z
  .object({
    confirmedOpen: z.number().int().nonnegative(),
    blockingOpen: z.number().int().nonnegative(),
    waived: z.number().int().nonnegative(),
    fixed: z.number().int().nonnegative(),
    hypotheses: z.number().int().nonnegative(),
  })
  .strict();
export type ReviewSummary = z.infer<typeof ReviewSummarySchema>;

export const ReviewReportSchema = z
  .object({
    schemaVersion: z.literal(REVIEW_SCHEMA_VERSION),
    runId: z.string().min(1),
    baseRef: z.string().min(1),
    headRef: z.string().min(1),
    revision: z.string().min(1),
    scope: z.array(z.string()),
    standardsAssessment: z.string().min(1),
    specificationAssessment: z.string().min(1),
    scannerRuns: z.array(ScannerRunSummarySchema),
    codeIntelProvenance: CodeIntelProvenanceSchema.optional(),
    ciEvidence: ReviewCiEvidenceSchema.optional(),
    findings: z.array(ReviewFindingSchema),
    summary: ReviewSummarySchema,
    status: z.enum(['passed', 'failed']),
    generatedAt: z.string().min(1),
  })
  .strict();
export type ReviewReport = z.infer<typeof ReviewReportSchema>;

export const ReviewSettingsSectionSchema = z
  .object({
    required: z.boolean().default(false),
    blockOn: z.array(ReviewSeveritySchema).default(['P0', 'P1']),
    scanners: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type ReviewSettingsSection = z.infer<typeof ReviewSettingsSectionSchema>;
