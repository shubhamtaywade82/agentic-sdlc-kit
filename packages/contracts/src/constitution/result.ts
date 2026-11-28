// packages/contracts/src/constitution/result.ts
//
// Outcome of evaluating one engineering rule (ADR-0023 §2, §5).
//
// Invariant: a broken or absent checker is never a pass. Only `passed`
// means the checker ran and found no new violations. A blocking rule with
// any other outcome blocks the gate; advisory and shadow outcomes are
// reported but never gate.

import { z } from 'zod';
import { EnforcementModeSchema } from './rule.js';

export const RULE_OUTCOMES = [
  'passed',
  'violations',
  'adapter-unavailable',
  'adapter-error',
  'timed-out',
  'not-evaluated',
] as const;
export const RuleOutcomeSchema = z.enum(RULE_OUTCOMES);
export type RuleOutcome = z.infer<typeof RuleOutcomeSchema>;

export const RuleViolationSchema = z.object({
  ruleId: z.string().min(1),
  path: z.string().min(1),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/, 'fingerprint must be sha256 hex'),
  line: z.number().int().positive().optional(),
  message: z.string().min(1),
});
export type RuleViolation = z.infer<typeof RuleViolationSchema>;

export const RuleResultSchema = z
  .object({
    ruleId: z.string().min(1),
    mode: EnforcementModeSchema,
    outcome: RuleOutcomeSchema,
    // New violations only. Violations accepted by the baseline are counted.
    violations: z.array(RuleViolationSchema),
    baselined: z.number().int().nonnegative(),
    detail: z.string().optional(),
  })
  .superRefine((result, ctx) => {
    if (result.outcome === 'violations' && result.violations.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'a violations outcome must list at least one violation',
        path: ['violations'],
      });
    }
    if (result.outcome !== 'violations' && result.violations.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `outcome ${result.outcome} cannot carry violations`,
        path: ['violations'],
      });
    }
  });
export type RuleResult = z.infer<typeof RuleResultSchema>;

export const GateStatusSchema = z.enum(['passed', 'failed', 'blocked']);
export type GateStatus = z.infer<typeof GateStatusSchema>;

/**
 * Gate roll-up over blocking rules only. New violations fail the gate. Any
 * other non-passing outcome from a blocking rule blocks it: the rule could not
 * be verified, which is not the same as clean.
 */
export function rollupRuleGate(results: ReadonlyArray<RuleResult>): GateStatus {
  const blocking = results.filter((r) => r.mode === 'blocking');
  if (blocking.some((r) => r.outcome === 'violations')) return 'failed';
  if (blocking.some((r) => r.outcome !== 'passed')) return 'blocked';
  return 'passed';
}
