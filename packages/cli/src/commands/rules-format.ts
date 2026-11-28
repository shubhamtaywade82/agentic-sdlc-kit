// packages/cli/src/commands/rules-format.ts
//
// Human-readable lines for rule results (ADR-0023). Shared by `kit verify`
// and `kit rules` so both report the same facts the same way.

import type { RuleResult } from '@agentic-sdlc-kit/contracts';

export function formatRuleResultLine(result: RuleResult): string {
  const head = `  - ${result.ruleId.padEnd(28)} ${result.mode.padEnd(9)} ${result.outcome.toUpperCase()}`;
  const counts =
    result.violations.length > 0 || result.baselined > 0
      ? ` (${result.violations.length} new, ${result.baselined} baselined)`
      : '';
  const detail = result.detail ? ` — ${result.detail}` : '';
  return `${head}${counts}${detail}`;
}

export function formatViolationLines(result: RuleResult): string[] {
  return result.violations.map(
    (v) => `      ${v.path}:${v.line ?? '?'}  ${v.message}`,
  );
}
