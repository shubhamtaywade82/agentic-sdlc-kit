// packages/contracts/src/project/project-profile.ts
//
// ProjectProfile: the versioned per-repository configuration contract.
//
// Commands are argument arrays, never shell strings. The M6 executor runs
// them with shell: false. A string command is a contract violation.
//
// Project kind is modelled separately from the stack (ADR-ECO-006): a
// TypeScript SDK and a Next.js workbench can share `node-typescript` in
// `stack` while differing in `kind` and therefore in verification and
// release expectations. Both `kind` and `release` are optional and
// additive to schemaVersion 1: profiles written before ADR-ECO-006 stay
// valid and keep their exact previous meaning.
//
// See docs/contracts/CONTRACTS.md §2, ADR-0008 and ADR-ECO-006.

import { z } from 'zod';
import { CodeIntelligenceConfigSchema } from '../code-intelligence/provider.js';
import { STRICTNESS_MODES } from '../control-plane/autonomy-vocabulary.js';
import { ReviewSettingsSectionSchema } from '../review/findings.js';
import { RoutingSettingsSectionSchema } from '../routing/routing-settings.js';
import { StrengthSettingsSchema } from '../verification/strength.js';

/**
 * Schema version for the ProjectProfile contract. Bumped on breaking
 * changes; requires an ADR and a migration function in
 * core/artifacts/migrations/.
 */
export const PROJECT_PROFILE_SCHEMA_VERSION = 1 as const;

/**
 * A single command is an array of arguments. The executor MUST run with
 * shell: false. Empty arrays are rejected.
 */
export const CommandSchema = z
  .array(z.string().min(1))
  .min(1, 'command must be a non-empty array of arguments');

export const CommandsMapSchema = z
  .object({
    test: z.array(CommandSchema).optional(),
    lint: z.array(CommandSchema).optional(),
    typecheck: z.array(CommandSchema).optional(),
    build: z.array(CommandSchema).optional(),
  })
  .strict();

/**
 * Project kinds (ADR-ECO-006, plan D1). Independent from the technology
 * stack: two projects can share a stack and differ in kind.
 */
export const PROJECT_KINDS = [
  'application',
  'service',
  'library',
  'ruby-gem',
  'agent-runtime',
  'trading-bot',
  'workbench',
  'infrastructure',
  'monorepo',
  'generic',
] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/**
 * Release channels a project can declare (plan D1). A profile without a
 * `release` section makes no release claim at all.
 */
export const RELEASE_CHANNELS = [
  'npm',
  'rubygems',
  'github-release',
  'marketplace',
  'internal',
  'none',
] as const;
export type ReleaseChannel = (typeof RELEASE_CHANNELS)[number];

/**
 * One per-edit quick-check rule (PORT-3, from the cursor-kit synthesis):
 * files matching `pattern` (a glob over the repo-relative path) are
 * checked by `command` after `{file}` is substituted with the matched
 * path. Advisory by design — quick checks surface errors early at edit
 * time and never gate anything (the phase gates own enforcement).
 */
export const QuickCheckRuleSchema = z
  .object({
    pattern: z.string().min(1),
    command: CommandSchema,
  })
  .strict();
export type QuickCheckRule = z.infer<typeof QuickCheckRuleSchema>;

/**
 * Verification settings overlay (ADR-0022). Optional, absent by
 * default: a profile without a `verification` section keeps the exact
 * pre-ADR-0022 behavior — strength evidence is opt-in.
 */
export const VerificationSettingsSectionSchema = z
  .object({
    strength: StrengthSettingsSchema.optional(),
    quickChecks: z.array(QuickCheckRuleSchema).optional(),
  })
  .strict();
export type VerificationSettingsSection = z.infer<typeof VerificationSettingsSectionSchema>;

/**
 * Stop-gate settings overlay (PORT-2, ADR-0034). Optional, absent by
 * default: the stop gate runs test/lint/typecheck; `build: true` opts
 * the (usually slower) build command into the stop-time check set.
 */
export const StopGateSettingsSchema = z
  .object({
    build: z.boolean().optional(),
    /**
     * Failures already present on the tree a session started from (ADR-0052):
     * `advise` (default) reports them without blocking the stop; `block`
     * keeps the pre-baseline behaviour.
     */
    preexisting: z.enum(['advise', 'block']).optional(),
    /**
     * `fingerprint` (default) records only the starting tree at session start;
     * `checks` also runs the checks then, so the baseline is known even when
     * the agent edits before its first stop.
     */
    baseline: z.enum(['fingerprint', 'checks']).optional(),
    /**
     * `false` turns off holding a stop that leaves the session's feature run
     * unfinished (ADR-0066). Absent or `true` holds it.
     */
    continueRun: z.boolean().optional(),
  })
  .strict();
export type StopGateSettings = z.infer<typeof StopGateSettingsSchema>;

/**
 * Budget settings overlay (PORT-4, ADR-0036). Optional, absent by
 * default: `runMinutes` bounds a feature run's wall-clock budget — the
 * ceiling `kit next` derives its economy-mode text from. Only the
 * ceiling is configurable; the 70%/90% economy thresholds are fixed
 * policy, not knobs (a budget the agent can negotiate upward is not a
 * ceiling).
 */
export const BudgetsSettingsSchema = z
  .object({
    /** Whole minutes for one feature run's wall-clock budget (default 120). */
    runMinutes: z.number().int().min(5).max(2880).optional(),
  })
  .strict();
export type BudgetsSettings = z.infer<typeof BudgetsSettingsSchema>;

/**
 * Project strictness (ADR-0052): the strictness the repository asks for, in the
 * same three modes as the autonomy policy and the TDD write gate. Since UEO-G1
 * (Q2) it can only tighten what trusted Kit config sets (`resolveStrictness`):
 * a looser value is ignored and reported, and absent means the Kit setting or,
 * with none, `STRICTNESS_DEFAULT` (`enforced`).
 */
export const ProjectStrictnessSchema = z.enum(STRICTNESS_MODES);
/**
 * @deprecated UEO-G1: no longer the route's default; kept for API
 * compatibility. Use `STRICTNESS_DEFAULT` (`enforced`) and `resolveStrictness`.
 * Removed in the next major version.
 */
export const PROJECT_STRICTNESS_DEFAULT = 'advisory' as const;

/** Release contract section (ADR-ECO-006). */
export const ReleaseSettingsSectionSchema = z
  .object({
    channel: z.enum(RELEASE_CHANNELS),
  })
  .strict();
export type ReleaseSettingsSection = z.infer<typeof ReleaseSettingsSectionSchema>;

export const ProjectProfileSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_PROFILE_SCHEMA_VERSION),
    name: z.string().min(1).max(128, 'name must be 1-128 chars'),
    // Project kind, separate from stack (ADR-ECO-006). Optional and
    // additive: absent means the pre-ADR-ECO-006 behaviour.
    kind: z.enum(PROJECT_KINDS).optional(),
    // Project strictness (ADR-0052). Optional; tighten only (UEO-G1).
    strictness: ProjectStrictnessSchema.optional(),
    stack: z
      .array(
        z
          .string()
          .min(1)
          .max(64)
          .regex(/^[a-z][a-z0-9-]*$/, 'stack entry must be lowercase kebab-case'),
      )
      .min(1, 'stack must contain at least one entry'),
    commands: CommandsMapSchema,
    // Release contract, optional (ADR-ECO-006).
    release: ReleaseSettingsSectionSchema.optional(),
    verification: VerificationSettingsSectionSchema.optional(),
    // Engineering constitution policy (ADR-0023). required: true means a failed
    // or unavailable constitution must never be reported as passing.
    constitution: z.object({ required: z.boolean() }).strict().optional(),
    // required: true makes validate-spec and feature start reject a SPEC without Reuse Decisions.
    reuseDecisions: z.object({ required: z.boolean() }).strict().optional(),
    // Optional Code Intelligence MCP integration (off/absent by default).
    codeIntelligence: CodeIntelligenceConfigSchema.optional(),
    // Optional first-class code review policy (opt-in required: false by default).
    review: ReviewSettingsSectionSchema.optional(),
    // Optional stop-gate settings (PORT-2): build opt-in for the
    // stop-time check set. Absent keeps the default check set.
    stopGate: StopGateSettingsSchema.optional(),
    // Optional budget settings (PORT-4): the run wall-clock ceiling.
    // Absent keeps the default 120-minute budget.
    budgets: BudgetsSettingsSchema.optional(),
    // Read so that a profile declaring it loads, and ignored: a repository file cannot approve for the
    // user or let an agent answer for them (ADR-0060 Amendment 1).
    approvals: z
      .object({
        allowAlways: z.array(z.string().min(1).max(64)).default([]),
        allowAgentRelayed: z.array(z.string().min(1).max(64)).default([]),
      })
      .strict()
      .optional(),
    // Optional routing policy (issue #48, ADR-0054). Absent means suggest-only with no policy default.
    routing: RoutingSettingsSectionSchema.optional(),
  })
  .strict();

export type ProjectProfile = z.infer<typeof ProjectProfileSchema>;

export type CommandsMap = z.infer<typeof CommandsMapSchema>;
export type Command = z.infer<typeof CommandSchema>;

/**
 * Convenience constructor: builds a profile and validates it. Throws
 * (programmer error) if invalid — production callers should use the schema
 * directly and surface a PROFILE_INVALID Result.
 */
export function makeProfile(input: Omit<ProjectProfile, 'schemaVersion'>): ProjectProfile {
  return ProjectProfileSchema.parse({ ...input, schemaVersion: PROJECT_PROFILE_SCHEMA_VERSION });
}
