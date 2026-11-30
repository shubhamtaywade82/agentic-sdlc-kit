// packages/contracts/src/improvement/finding.ts
//
// A finding is one deterministic observation about a repository: a rule matched at a location.
// INVARIANT: a finding never carries the matched value. Only the rule, the location and a
// fingerprint are stored, so findings, reports, issues and logs cannot leak the data they describe.
// The fingerprint is derived from rule, path, line and column, never from the value.

import { z } from 'zod';

export const FINDING_SCHEMA_VERSION = 1 as const;

// Same ladder as the secret-guard finding contract, so PII and secret findings share one scale.
export const FindingSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;

export const RuleIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);

// Repository-relative path, forward slashes, never absolute.
export const RepoPathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.includes('\\'), {
    message: 'path must be repository-relative with forward slashes',
  });

export const FindingSchema = z
  .object({
    schemaVersion: z.literal(FINDING_SCHEMA_VERSION),
    rule: RuleIdSchema,
    severity: FindingSeveritySchema,
    path: RepoPathSchema,
    line: z.number().int().positive(),
    column: z.number().int().positive(),
    fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
  })
  .strict();
export type Finding = z.infer<typeof FindingSchema>;

export const ScanReportSchema = z
  .object({
    schemaVersion: z.literal(FINDING_SCHEMA_VERSION),
    mode: z.string().min(1),
    scannedFiles: z.number().int().nonnegative(),
    skippedFiles: z.number().int().nonnegative(),
    ignoredGlobs: z.number().int().nonnegative(),
    findings: z.array(FindingSchema),
  })
  .strict();
export type ScanReport = z.infer<typeof ScanReportSchema>;
