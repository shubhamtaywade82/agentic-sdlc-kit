// packages/cli/src/commands/validate-plan.ts
//
// `kit validate-plan [path] [--json]`.
// Validates an implementation plan against schema, DAG acyclicity, and vertical slices.

import path from 'node:path';
import {
  checkPlanDirCriteriaLock,
  loadPlan,
  type CriteriaLockCheck,
  type PlanValidationResult,
} from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

export const validatePlanCommand: Command = {
  name: 'validate-plan',
  summary: 'Validate an implementation plan against schema, DAG acyclicity, and task references.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const isJson = ctx.argv.includes('--json');
    const targetArg = ctx.argv.find((a) => !a.startsWith('-'));
    const targetPath = path.resolve(ctx.cwd, targetArg ?? 'docs/plans');

    const res = await loadPlan(targetPath);
    if (!res.ok) {
      if (isJson) {
        ctx.stdout(JSON.stringify({ valid: false, error: res.error }, null, 2) + '\n');
      } else {
        ctx.stderr(`kit validate-plan: FAIL: ${res.error.message}\n`);
      }
      return { exitCode: 1, message: res.error.message };
    }

    // PORT-1 (ADR-0033): when a criteria lock sits beside this plan, the
    // plan must still match it — validating a drifted plan green while
    // the run gates refuse it would be a lie. No lock beside the plan:
    // nothing to check (pre-start, or an arbitrary plan path).
    const lockRes = await checkPlanDirCriteriaLock(targetPath, res.value.plan);
    if (!lockRes.ok) {
      if (isJson) {
        ctx.stdout(JSON.stringify({ valid: false, error: lockRes.error }, null, 2) + '\n');
      } else {
        ctx.stderr(`kit validate-plan: FAIL: ${lockRes.error.message}\n`);
      }
      return { exitCode: 1, message: lockRes.error.message };
    }

    if (isJson) {
      ctx.stdout(JSON.stringify({ valid: true, ...res.value }, null, 2) + '\n');
    } else {
      ctx.stdout(formatSuccessSummary(res.value, lockRes.value));
      for (const line of res.value.storyKindSummary) ctx.stdout(`  ${line}\n`);
    }
    return { exitCode: 0 };
  },
};

function formatSuccessSummary(val: PlanValidationResult, lock: CriteriaLockCheck): string {
  const { plan, analysis, targetingWarnings } = val;
  const highRisk = plan.tasks.filter((t) => t.risk === 'high').length;
  const lines: string[] = [
    `kit validate-plan: PASS`,
    `Feature:       ${plan.featureId}`,
    `Tasks:         ${plan.tasks.length} total (${highRisk} high risk)`,
    `Slices:        ${plan.verticalSlices.length} vertical slices`,
    `Execution DAG: ${analysis.executionOrder.join(' -> ')}`,
  ];
  if (lock.status === 'locked' && lock.lock) {
    lines.push(
      `Criteria lock: verified (${lock.lock.entries.length} task(s), ` +
        `hash ${lock.lock.lockHash.slice(0, 8)}…)`,
    );
  }
  // WF-02: advisory targeting findings — the plan validates, but these
  // task commands are not tied to the task's likelyFiles. Red/Green
  // evidence from them is not task-scoped (audit WF-02).
  if (targetingWarnings.length > 0) {
    lines.push('');
    lines.push(`Targeting warnings (${targetingWarnings.length}):`);
    for (const w of targetingWarnings) {
      lines.push(`  - ${w.taskId}: ${w.message}`);
    }
  }
  return lines.join('\n') + '\n';
}

function formatHelp(): string {
  return [
    'Usage: kit validate-plan [path] [--json]',
    '',
    'Validate an implementation plan for schema compliance, task dependency integrity,',
    'acyclic execution order, and (WF-02) verification-command targeting: fabricated',
    'commands (no-ops, inline eval) fail; commands not tied to the task\'s likelyFiles',
    'surface as targeting warnings. When a criteria-lock.json sits beside the plan',
    '(ADR-0033), the plan must still match it: drift fails validation.',
    '',
    'Options:',
    '  --json    Output machine-readable validation result',
    '  --help    Show this message',
    '',
  ].join('\n');
}
