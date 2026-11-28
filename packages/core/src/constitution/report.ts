// packages/core/src/constitution/report.ts
//
// Folds a constitution evaluation into a VerificationReport (ADR-0023 §5).
// The constitution becomes one `constitution` check, so the existing roll-up
// decides the report status, plus per-rule detail under `rules`.

import {
  rollupReportStatus,
  type Result,
  type Check,
  type RuleResult,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import type { ConstitutionEvaluation } from './evaluate.js';

const CHECK_ID = 'constitution';

function describeNonPassing(result: RuleResult): string {
  const detail = result.detail ? `: ${result.detail}` : '';
  return `${result.ruleId} ${result.outcome}${detail}`;
}

function evidenceFor(results: readonly RuleResult[]): string[] {
  return results.flatMap((r) =>
    r.violations.map((v) => `${v.path}:${v.line ?? '?'} ${v.ruleId}: ${v.message}`),
  );
}

function checkFor(evaluation: ConstitutionEvaluation): Check {
  const nonPassing = evaluation.results.filter((r) => r.outcome !== 'passed');
  return {
    id: CHECK_ID,
    status: evaluation.gate,
    ...(nonPassing.length > 0 ? { errors: nonPassing.map(describeNonPassing) } : {}),
    ...(evaluation.results.some((r) => r.violations.length > 0)
      ? { evidence: evidenceFor(evaluation.results) }
      : {}),
  };
}

function withCheck(
  report: VerificationReport,
  check: Check,
  rules: readonly RuleResult[],
): VerificationReport {
  const checks = [...report.checks, check];
  const rolled = rollupReportStatus(checks);
  // A run with no commands was never verified. A passing constitution must
  // not turn that into `passed`; only failures can override it.
  const status = rolled === 'passed' && report.checks.length === 0 ? 'blocked' : rolled;
  return { ...report, checks, status, rules: [...rules] };
}

/**
 * Returns the report with the constitution applied. An evaluation error
 * blocks the report: the project's rules could not be checked.
 */
export function applyConstitution(
  report: VerificationReport,
  evaluation: Result<ConstitutionEvaluation>,
): VerificationReport {
  if (!evaluation.ok) {
    return withCheck(report, { id: CHECK_ID, status: 'blocked', errors: [evaluation.error.message] }, []);
  }
  if (!evaluation.value.rulesDirPresent) return report;
  return withCheck(report, checkFor(evaluation.value), evaluation.value.results);
}
