// packages/contracts/src/work/vocabulary.ts
//
// Shared enum schemas for the work domain (CT-10 through CT-14).
// This module has no imports from sibling work modules, so it can be
// imported by any work-module file without creating circular dependencies.

import { z } from 'zod';

/** What a developer can be doing. Not exclusive: a request can carry several. */
export const WORK_KINDS = [
  'explore',
  'explain',
  'research',
  'spike',
  'poc',
  'design',
  'architecture-review',
  'feature',
  'extend',
  'fix',
  'debug',
  'refactor',
  'cleanup',
  'optimize',
  'upgrade',
  'migrate',
  'test-improve',
  'document',
  'review',
  'ci-fix',
  'release',
  'incident',
  'chore',
] as const;
export const WorkKindSchema = z.enum(WORK_KINDS);
export type WorkKind = z.infer<typeof WorkKindSchema>;

/** The intended maturity of the output; independent of whether the work is done. */
export const WORK_MATURITY = [
  'exploratory',
  'experimental',
  'validated',
  'production-candidate',
  'production',
] as const;
export const WorkMaturitySchema = z.enum(WORK_MATURITY);
export type WorkMaturity = z.infer<typeof WorkMaturitySchema>;

/** The evidence that makes a completion claim for this kind of work trustworthy. */
export const VERIFICATION_PROFILES = [
  'evidence-citations',
  'smoke',
  'existing-checks',
  'characterization',
  'regression-test',
  'red-green-refactor',
  'benchmark-compare',
  'docs-check',
  'plan-validation',
  'ci-green',
] as const;
export const VerificationProfileSchema = z.enum(VERIFICATION_PROFILES);
export type VerificationProfile = z.infer<typeof VerificationProfileSchema>;

// The autonomy ceiling (A0-A4) const and type are defined in
// control-plane/autonomy-vocabulary.ts (canonical source, zod-free).
// The zod schema is defined here since this module imports zod.
import { AUTONOMY_CEILINGS } from '../control-plane/autonomy-vocabulary.js';
export { AUTONOMY_CEILINGS } from '../control-plane/autonomy-vocabulary.js';
export { type AutonomyCeiling } from '../control-plane/autonomy-vocabulary.js';
export const AutonomyCeilingSchema = z.enum(AUTONOMY_CEILINGS);
