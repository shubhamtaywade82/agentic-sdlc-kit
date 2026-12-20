// packages/contracts/src/work/index.ts
//
// Work intake (ADR-0052): the vocabulary a host, Mods or Nexum uses to say
// what kind of engineering work a request is, how mature its output is meant
// to be, how it is verified, and which capabilities apply. A WorkRoute is
// advice computed by the Kit from the request and the repository: it never
// authorizes an operation (the autonomy policy and gates do that) and it
// never starts a governed run by itself.
//
// WorkflowMode (workflow/workflow.ts) is unchanged: `feature` and `fix`
// routes name it in `governedRun`; every other kind runs without a state
// machine, with the verification profile below.

import { z } from 'zod';
import { STRICTNESS_MODES } from '../control-plane/autonomy-vocabulary.js';
import { RiskBandSchema } from '../control-plane/schemas.js';

export const WORK_ROUTE_SCHEMA_VERSION = 1 as const;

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

export const GovernedRunKindSchema = z.enum(['feature', 'fix']);
export type GovernedRunKind = z.infer<typeof GovernedRunKindSchema>;

export const WorkKindScoreSchema = z.strictObject({
  kind: WorkKindSchema,
  confidence: z.number().min(0).max(1),
  /** The matched evidence, e.g. `text:"slow"` or `input:stack-trace`. */
  signals: z.array(z.string().min(1)),
});
export type WorkKindScore = z.infer<typeof WorkKindScoreSchema>;

export const CapabilityRefSchema = z.strictObject({
  /** Fully qualified: `agentic-rails-pack/rails-performance`, `kit/stop-gate`, `ecosystem/rails-flow-explorer`. */
  id: z.string().min(1),
  source: z.enum(['skill-pack', 'kit', 'ecosystem']),
  kind: z.enum(['skill', 'command', 'tool', 'workflow']),
  reason: z.string().min(1),
  /** False when the capability is known but not installed or not ready; never silently dropped. */
  available: z.boolean(),
});
export type CapabilityRef = z.infer<typeof CapabilityRefSchema>;

export const WorkStartingPointSchema = z.strictObject({
  isRepo: z.boolean(),
  branch: z.string(),
  /** Uncommitted changes exist: existing work to adopt, never to discard. */
  dirty: z.boolean(),
  /** Kit feature runs with an unfinished task. */
  activeRuns: z.array(z.string()),
});
export type WorkStartingPoint = z.infer<typeof WorkStartingPointSchema>;

export const WorkPostureSchema = z.strictObject({
  strictness: z.enum(STRICTNESS_MODES),
  /** Highest risk band this route expects to need; higher operations still go to the policy. */
  ceiling: RiskBandSchema,
  /** Controls that refuse regardless of the route. */
  hardDenies: z.array(z.string().min(1)),
  /** Discipline the route recommends; none of it blocks. */
  advisories: z.array(z.string().min(1)),
});
export type WorkPosture = z.infer<typeof WorkPostureSchema>;

export const WorkRouteSchema = z.strictObject({
  schemaVersion: z.literal(WORK_ROUTE_SCHEMA_VERSION),
  /** Primary first. Never empty: with no signal the route is `explore` at low confidence. */
  kinds: z.array(WorkKindScoreSchema).min(1),
  maturity: WorkMaturitySchema,
  verification: VerificationProfileSchema,
  /** The Kit state machine this work fits, when one does; the route never starts it. */
  governedRun: GovernedRunKindSchema.nullable(),
  startingPoint: WorkStartingPointSchema,
  stacks: z.array(z.string()),
  capabilities: z.array(CapabilityRefSchema),
  posture: WorkPostureSchema,
  /** Ordered steps for the primary kind; later kinds append their distinct steps. */
  recipe: z.array(z.string().min(1)).min(1),
  /** What the route could not see or rely on (missing packs, unbuilt integrations). */
  limitations: z.array(z.string().min(1)),
});
export type WorkRoute = z.infer<typeof WorkRouteSchema>;
