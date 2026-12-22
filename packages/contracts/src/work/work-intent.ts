// packages/contracts/src/work/work-intent.ts
//
// Universal work model — CT-10/11: intent inference.
//
// `WorkIntent` is what the router infers from a developer request:
// the primary objective, secondary objectives, confidence, and why.
// It is distinct from the raw `WorkRequest` and from the computed
// `WorkRoute`. Intent is inferred; route is computed; plan is built;
// execution is delegated; evidence is recorded.
//
// Contracts imports nothing from sibling packages. This file declares
// only types and zod schemas used by the universal work model.

import { z } from 'zod';
import {
  WorkKindSchema,
  WorkMaturitySchema,
  AutonomyCeilingSchema,
} from './vocabulary.js';
import { RiskBandSchema } from '../control-plane/schemas.js';

const SCHEMA_VERSION = 1 as const;

const timestamp = z.string().min(1);
const identifier = z.string().min(1);

/** A single work intent — what kind of work, how confident, and why. */
export const IntentScoreSchema = z.strictObject({
  kind: WorkKindSchema,
  confidence: z.number().min(0).max(1),
  /** Matched evidence, e.g. `text:"slow"` or `input:stack-trace`. */
  signals: z.array(z.string().min(1)),
});
export type IntentScore = z.infer<typeof IntentScoreSchema>;

/** The autonomy ceiling for this work — what the environment may do
 *  without asking. Higher operations still go to the autonomy policy. */
// AUTONOMY_CEILINGS and AutonomyCeilingSchema are imported from vocabulary.ts
// (re-exported below). No local declaration needed.

/** Inferred intent from a developer request. */
export const WorkIntentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Primary objective — the kind of work the developer is asking for. */
  primary: IntentScoreSchema,
  /** Secondary objectives discovered alongside the primary. */
  secondary: z.array(IntentScoreSchema).default([]),
  /** Overall confidence in the intent classification. */
  confidence: z.number().min(0).max(1),
  /** Human-readable explanation of why this intent was inferred. */
  explanation: z.string().min(1),
  /** Desired maturity of the output, if the developer stated one. */
  desiredMaturity: WorkMaturitySchema.optional(),
  /** Autonomy ceiling the developer or environment has set. */
  autonomyCeiling: AutonomyCeilingSchema.default('A2'),
  /** Risk band ceiling this work expects to need. */
  riskCeiling: RiskBandSchema.default('R2'),
});
export type WorkIntent = z.infer<typeof WorkIntentSchema>;

/** Raw developer request — what the developer said and supplied. */
export const WorkRequestSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Unique identifier for this work request. */
  id: identifier,
  /** Natural language request text. */
  text: z.string().min(1).max(50000),
  /** Pasted logs, stack traces, diffs, URLs, or other supplied context. */
  attachments: z.array(z.string().max(20000)).max(10).default([]),
  /** Desired outcome, if the developer stated one. */
  desiredOutcome: z.string().min(1).optional(),
  /** Scope: which repositories, paths, or work items are in bounds. */
  scope: z
    .object({
      repositories: z.array(z.string().min(1)).default([]),
      paths: z.array(z.string().min(1)).default([]),
      workItemIds: z.array(z.string().min(1)).default([]),
    })
    .default(() => ({ repositories: [], paths: [], workItemIds: [] })),
  /** Constraints: maturity, autonomy ceiling, required standards, budget. */
  constraints: z
    .object({
      maturity: WorkMaturitySchema.optional(),
      autonomyCeiling: AutonomyCeilingSchema.default('A2'),
      requiredStandards: z.array(z.string().min(1)).default([]),
      budgetMs: z.number().int().positive().optional(),
    })
    .default(() => ({ autonomyCeiling: 'A2' as const, requiredStandards: [] as string[] })),
  /** When the request was made. */
  recordedAt: timestamp,
});
export type WorkRequest = z.infer<typeof WorkRequestSchema>;

export const workRequestSchema = WorkRequestSchema;
export const workIntentSchema = WorkIntentSchema;