// packages/contracts/src/stack-pack/manifest.ts
//
// Stack pack manifest (M14-01, M14-02; ADR-0023). The single contract for a technology pack: its
// identity and compatibility, the evidence that detects it, the commands it contributes, and the
// skills, rules and templates it ships.
//
// The schema is strict. An unknown key fails the load, so a typo such as `commnds:` cannot silently
// drop a command. Nothing here can name a gate, an approval or a verification threshold: the schema
// has no such field, so a pack cannot weaken the kit's own evidence and approval gates.

import { z } from 'zod';

export const STACK_PACK_MANIFEST_SCHEMA_VERSION = 1 as const;

function isSafeRelativePath(p: string): boolean {
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.includes('\\')) return false;
  return !p.split('/').some((segment) => segment === '..');
}

function compiles(source: string): boolean {
  try {
    new RegExp(source, 'm');
    return true;
  } catch {
    return false;
  }
}

const KebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'kebab-case id');
const SafePath = z
  .string()
  .min(1)
  .refine(isSafeRelativePath, 'path must be relative to the repository root, without traversal');
// Bounded: pack-authored patterns run over bounded file text, and a long pattern is a review smell.
const RegexSource = z.string().min(1).max(256).refine(compiles, 'invalid regular expression');

export const RuleSetRefSchema = z.strictObject({
  id: KebabId,
  // Relative to the pack root: a YAML rule file, or a directory of them.
  path: z
    .string()
    .min(1)
    .refine(isSafeRelativePath, 'path must be relative to the pack root, without traversal'),
});
export type RuleSetRef = z.infer<typeof RuleSetRefSchema>;

/**
 * Evidence that a repository has something, evaluated read-only against its root. There are four
 * primitives and two combinators, and no negation: a pack says what it needs, and `supersedes`
 * says which stack it replaces.
 */
export type EvidenceRule =
  | { exists: string }
  | { fileMatches: { path: string; pattern: string } }
  | { jsonHasKey: { path: string; key: string } }
  | { allOf: EvidenceRule[] }
  | { anyOf: EvidenceRule[] };

export const EvidenceRuleSchema: z.ZodType<EvidenceRule> = z.lazy(() =>
  z.union([
    z.strictObject({ exists: SafePath }),
    z.strictObject({ fileMatches: z.strictObject({ path: SafePath, pattern: RegexSource }) }),
    z.strictObject({ jsonHasKey: z.strictObject({ path: SafePath, key: z.string().min(1) }) }),
    z.strictObject({ allOf: z.array(EvidenceRuleSchema).min(1) }),
    z.strictObject({ anyOf: z.array(EvidenceRuleSchema).min(1) }),
  ]),
);

/** Detects a stack. Core maps the matched stack id onto the pack's declared `stacks`. */
const DetectionSchema = z.strictObject({ stack: KebabId, requires: EvidenceRuleSchema });

/**
 * A test framework or linter, identified so that commands can name it in `when`. An `exclusive` tool that
 * holds for the primary pack restricts that pack to the commands gated by it, which is how a `node --test`
 * project runs only its test step.
 */
const ToolSchema = z.strictObject({
  id: KebabId,
  requires: EvidenceRuleSchema,
  exclusive: z.boolean().default(false),
});

/**
 * One argv for a lifecycle step. `when` names a detected tool; an absent `when` always applies.
 * Within a pack the first applicable entry per step is used, so list order is precedence.
 */
const CommandSchema = z.strictObject({
  when: KebabId.optional(),
  argv: z.array(z.string().min(1)).min(1),
});

const CommandsSchema = z.strictObject({
  test: z.array(CommandSchema).default([]),
  lint: z.array(CommandSchema).default([]),
  typecheck: z.array(CommandSchema).default([]),
  build: z.array(CommandSchema).default([]),
});

/**
 * The pack's contribution to code intelligence. The provider id is validated against the integration
 * registry at load time, not here, so an unknown id is reported as an error rather than accepted.
 * The remaining fields are the provider's client contract: which external-MCP server reaches it, the
 * policy `kit codeintel setup` recommends, and the health call the doctor makes. All of it is pack
 * data, so the generic command never names a technology (ADR-0045).
 */
const CodeIntelligenceHealthSchema = z.strictObject({
  // The read-only tool the doctor calls through the broker, e.g. an MCP health probe. Underscores are
  // allowed here and nowhere else in the schema because MCP tool names use them (rfe_health).
  tool: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{0,63}$/, 'lowercase letters, digits, hyphens or underscores'),
  // The envelope contract version this kit was tested against. A different version fails the doctor
  // rather than being read as if the payload still had the same shape.
  schemaVersion: z.string().min(1).max(64),
  // The provider status string that means reachable.
  okStatus: z.string().min(1).max(64),
  // Display label for the runtime behind the provider, used in doctor output.
  label: z.string().min(1).max(64),
});

const CodeIntelligenceContributionSchema = z.strictObject({
  provider: KebabId,
  // The external-MCP server the provider is reached through (kit mcp install <serverId>).
  serverId: KebabId,
  // The recommended failure policy setup writes; the user's own settings are never replaced.
  failOpen: z.boolean().default(true),
  requireFreshRevision: z.boolean().default(true),
  // Without health the contribution installs, but the doctor has no health call to make.
  health: CodeIntelligenceHealthSchema.optional(),
  // An optional provider that is unavailable is reported as unavailable, never as success.
  optional: z.boolean().default(true),
});

export const StackPackManifestSchema = z.strictObject({
  schemaVersion: z.literal(STACK_PACK_MANIFEST_SCHEMA_VERSION),
  id: KebabId,
  name: z.string().min(1),
  description: z.string().min(1),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'semver'),
  // The stacks this pack covers (e.g., ["node-typescript"]).
  stacks: z.array(KebabId).min(1),
  // Alternative names that resolve to this pack's stacks (e.g., "rails-hotwire" for "ruby-rails").
  aliases: z.array(KebabId).default([]),
  // Required kit compatibility range.
  kitCompatibility: z.string().min(1),
  // Packs that must load first. A missing dependency is reported, never ignored.
  dependsOn: z.array(KebabId).default([]),
  // Stacks whose detection this pack replaces when its own detection holds.
  supersedes: z.array(KebabId).default([]),
  // Composition order across detected packs; lower runs first.
  order: z.number().int().default(100),
  detection: z.array(DetectionSchema).default([]),
  tools: z.array(ToolSchema).default([]),
  commands: CommandsSchema.default({ test: [], lint: [], typecheck: [], build: [] }),
  // Used instead of `commands` when this pack is the primary stack. A stack whose lint or typecheck tool the
  // scan cannot confirm declares only its test step here.
  primaryCommands: CommandsSchema.optional(),
  // Concatenates this pack's commands, step by step, with those of the first other detected stack. Rails
  // composes with the frontend or backend it sits beside, so both run in order.
  composes: z.boolean().default(false),
  codeIntelligence: CodeIntelligenceContributionSchema.optional(),
  // Skills this pack provides (relative paths within the pack).
  skills: z.array(z.string()).default([]),
  // Reference documents (markdown).
  references: z.array(z.string()).default([]),
  // Project templates this pack provides.
  templates: z.array(z.string()).default([]),
  // Removed field. Replaced by `commands`, so a pack cannot declare its commands twice.
  scripts: z
    .array(z.unknown())
    .max(0, 'scripts was replaced by commands: move each entry to commands.<step>')
    .optional(),
  // Typed EngineeringRule sets shipped with the pack (ADR-0023). Replaces the
  // opaque `policies` strings, which nothing ever read.
  ruleSets: z.array(RuleSetRefSchema).default([]),
  // Removed field. Accepted only when empty, so an old manifest that declares
  // entries fails loudly instead of losing them.
  policies: z
    .array(z.string())
    .max(0, 'policies was replaced by ruleSets (ADR-0023): move each entry to ruleSets')
    .optional(),
});

export type StackPackManifest = z.infer<typeof StackPackManifestSchema>;

/**
 * Skill loading rules (M14-02). How the kit discovers and loads
 * stack-specific skills.
 */
export const SkillLoadingRuleSchema = z.object({
  // The skill name to load.
  skill: z.string().min(1),
  // The stacks that should load this skill.
  appliesToStacks: z.array(z.string()),
  // The trigger that loads the skill (on-demand vs always-loaded).
  trigger: z.enum(['on-demand', 'always-loaded']).default('on-demand'),
  // The path within the pack where the skill lives.
  path: z.string().min(1),
});

export type SkillLoadingRule = z.infer<typeof SkillLoadingRuleSchema>;
