// packages/contracts/src/constitution/rule.ts
//
// ADR-0023: one model for artifact-level engineering rules (what code may
// look like). Action-level governance (what the agent may do) stays in the
// runtime-guard PolicyPack; merging them would weaken ADR-0009's
// terminal-deny invariant.

import { z } from 'zod';

export const RULE_SCHEMA_VERSION = 1 as const;
export const BASELINE_SCHEMA_VERSION = 1 as const;

const GIT_SHA = /^[0-9a-f]{7,40}$/;

export const EnforcementModeSchema = z.enum(['off', 'shadow', 'advisory', 'blocking']);
export type EnforcementMode = z.infer<typeof EnforcementModeSchema>;

export const RuleStatusSchema = z.enum(['proposed', 'active', 'deprecated', 'retired']);
export type RuleStatus = z.infer<typeof RuleStatusSchema>;

export const RuleSourceSchema = z.enum([
  'declared', // harvested from linter config / AGENTS.md / ADR
  'detected', // inferred from code statistics
  'human',
  'review',
  'correction',
  'ci',
  'stack-default',
  'org-baseline',
]);
export type RuleSource = z.infer<typeof RuleSourceSchema>;

// Adapter registry for linter checks. Adding a tool is a contract change,
// not a rule-file edit: rules must not name arbitrary executables.
export const LINTER_TOOLS = ['eslint', 'rubocop', 'ruff', 'golangci-lint'] as const;
export const LinterToolSchema = z.enum(LINTER_TOOLS);
export type LinterTool = z.infer<typeof LinterToolSchema>;

// A command check references an ID that the project's existing verification
// configuration defines (executable, args, timeout). Rules never carry argv.
export const COMMAND_ID_PATTERN = /^[a-z][a-z0-9-]*$/;

// Core never parses code itself; each kind maps to exactly one adapter.
// A repository-relative path: no absolute paths, drive letters, backslashes or traversal.
// Rules reference files, so a rule can never reach outside the project it belongs to.
export function isRepoRelativePath(p: string): boolean {
  if (p.length === 0 || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.includes('\\')) return false;
  return !p.split('/').some((segment) => segment === '..');
}

export const RuleCheckSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('import-boundary'),
    from: z.string().min(1),
    allow: z.array(z.string()),
    deny: z.array(z.string()).default([]),
  }),
  z.object({
    kind: z.literal('ast-grep'),
    ruleFile: z.string().min(1).refine(isRepoRelativePath, 'ruleFile must be repository-relative, without traversal'),
  }),
  z.object({ kind: z.literal('linter'), tool: LinterToolSchema, ruleId: z.string().min(1) }),
  z.object({
    kind: z.literal('command'),
    commandId: z.string().regex(COMMAND_ID_PATTERN, 'commandId must be kebab-case'),
  }),
  z.object({ kind: z.literal('guidance-only') }),
]);
export type RuleCheck = z.infer<typeof RuleCheckSchema>;

export const EvidenceRefSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().positive().optional(),
  revision: z.string().regex(GIT_SHA, 'revision must be a git sha'),
  note: z.string().optional(),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const RuleScopeSchema = z.object({
  stacks: z.array(z.string()).default([]),
  paths: z.array(z.string().min(1)).min(1),
  exclude: z.array(z.string()).default([]),
});
export type RuleScope = z.infer<typeof RuleScopeSchema>;

export const RULE_ID_PATTERN = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*-\d{3}$/;

export const EngineeringRuleSchema = z
  .object({
    schemaVersion: z.literal(RULE_SCHEMA_VERSION),
    id: z.string().regex(RULE_ID_PATTERN, 'rule id must look like RAILS-SERVICE-001'),
    title: z.string().min(1).max(120),
    statement: z.string().min(1),
    rationale: z.string().min(1),
    scope: RuleScopeSchema,
    status: RuleStatusSchema,
    mode: EnforcementModeSchema,
    check: RuleCheckSchema,
    source: RuleSourceSchema,
    confidence: z.number().min(0).max(1),
    evidence: z.array(EvidenceRefSchema).default([]),
    owner: z.string().min(1),
    patternId: z.string().optional(),
    supersedes: z.array(z.string()).default([]),
    // Cross-repository sharing (ADR-0027). Off by default: a rule leaves its repository only when
    // it says so explicitly. Only rules move; patterns, decisions and memory do not.
    shareable: z.boolean().default(false),
    // Provenance for rules proposed by `kit onboard`: which candidate produced
    // the rule. Lets a re-run reuse the rule id instead of minting a duplicate.
    origin: z
      .object({
        candidateId: z.string().min(1),
        path: z.string().min(1),
        line: z.number().int().positive().optional(),
      })
      .optional(),
  })
  .superRefine((rule, ctx) => {
    const fail = (message: string, path: string[]): void =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, message, path });
    if (rule.mode === 'blocking' && rule.check.kind === 'guidance-only') {
      fail('blocking requires a deterministic check', ['check']);
    }
    if (rule.status === 'proposed' && rule.mode !== 'off' && rule.mode !== 'shadow') {
      fail('proposed rules may only run in off or shadow mode', ['mode']);
    }
    if (rule.mode === 'blocking' && rule.status !== 'active') {
      fail('only active rules may block', ['status']);
    }
    if ((rule.status === 'deprecated' || rule.status === 'retired') && rule.mode !== 'off') {
      fail(`${rule.status} rules must be off`, ['mode']);
    }
    if (rule.supersedes.includes(rule.id)) {
      fail('a rule cannot supersede itself', ['supersedes']);
    }
  });
export type EngineeringRule = z.infer<typeof EngineeringRuleSchema>;

export const BaselineEntrySchema = z.object({
  ruleId: z.string().regex(RULE_ID_PATTERN),
  path: z.string().min(1),
  // sha256(ruleId + path + normalized matched snippet): stable across
  // unrelated edits, unlike a line number.
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/, 'fingerprint must be sha256 hex'),
  // Identical violations share a fingerprint; the ratchet compares occurrence
  // counts so a new copy in the same file is not treated as accepted.
  count: z.number().int().positive().default(1),
});
export type BaselineEntry = z.infer<typeof BaselineEntrySchema>;

export const BaselineSchema = z
  .object({
    schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
    capturedAt: z.string().datetime(),
    revision: z.string().regex(GIT_SHA, 'revision must be a git sha'),
    entries: z.array(BaselineEntrySchema),
  })
  .superRefine((baseline, ctx) => {
    const seen = new Set<string>();
    baseline.entries.forEach((e, i) => {
      const key = `${e.ruleId}:${e.fingerprint}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate baseline entry ${key}`,
          path: ['entries', i],
        });
      }
      seen.add(key);
    });
  });
export type Baseline = z.infer<typeof BaselineSchema>;

const MODE_STRICTNESS: Readonly<Record<EnforcementMode, number>> = {
  off: 0,
  shadow: 1,
  advisory: 2,
  blocking: 3,
};

/**
 * Organization rules may only be tightened by lower scopes (ADR-0023).
 * True when `override` is at least as strict as `base`.
 */
export function isAtLeastAsStrict(override: EnforcementMode, base: EnforcementMode): boolean {
  return MODE_STRICTNESS[override] >= MODE_STRICTNESS[base];
}

/** Returns true when a violation in this mode must fail the verification gate. */
export function modeFailsGate(mode: EnforcementMode): boolean {
  return mode === 'blocking';
}
