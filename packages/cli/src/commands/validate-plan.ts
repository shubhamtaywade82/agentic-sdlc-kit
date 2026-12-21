// packages/cli/src/commands/validate-plan.ts
//
// `kit validate-plan [path] [--json]`.
// Validates an implementation plan against schema, DAG acyclicity, and vertical slices.

import path from 'node:path';
import {
  checkPlanDirCriteriaLock,
  evaluateNearCloneGate,
  loadPlan,
  type CriteriaLockCheck,
  type LikelyFileOverlap,
  type PlanValidationResult,
} from '@agentic-sdlc-kit/core';
import { runWithProvider } from '../application/agent-tools/code-intelligence.js';
import type { NearCloneResult } from '@agentic-sdlc-kit/core';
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

    // PORT-11 (ADR-0042): the near-clone gate — WARNINGS, never refusals.
    // Name-level overlap between the plan's task texts and the symbol
    // index, through the same runWithProvider the kit_code_* tools use,
    // so disabled/unavailable/refused degrade to notes, not errors.
    let nearClone: NearCloneResult | { status: string; reason: string } | undefined;
    try {
      const gateRes: { ok: boolean; value?: unknown } = await runWithProvider(
        { projectRoot: path.resolve(ctx.cwd) },
        async (provider, repoId) => evaluateNearCloneGate(res.value.plan, provider, await repoId()),
      );
      if (gateRes.ok) {
        const wrapped = gateRes.value as { status?: string; result?: unknown; reason?: string };
        if (wrapped.status === 'ok' && wrapped.result !== undefined) {
          nearClone = wrapped.result as NearCloneResult;
        } else if (wrapped.status !== undefined) {
          nearClone = { status: wrapped.status, reason: wrapped.reason ?? '' };
        }
      }
    } catch {
      // The gate is advisory: any provider failure degrades to a note.
    }

    if (isJson) {
      ctx.stdout(
        JSON.stringify(
          nearClone !== undefined
            ? { valid: true, ...res.value, nearClone }
            : { valid: true, ...res.value },
          null,
          2,
        ) + '\n',
      );
    } else {
      ctx.stdout(formatSuccessSummary(res.value, lockRes.value));
      for (const line of res.value.storyKindSummary) ctx.stdout(`  ${line}\n`);
      const gate =
        nearClone !== undefined && 'ran' in nearClone ? nearClone : undefined;
      const gateNote =
        nearClone !== undefined && 'status' in nearClone
          ? `near-clone gate: skipped — code intelligence is ${nearClone.status}${nearClone.reason ? ` (${nearClone.reason})` : ''}`
          : undefined;
      if (gateNote !== undefined) ctx.stdout(`  ${gateNote}\n`);
      if (gate !== undefined) {
        if (!gate.ran) {
          ctx.stdout(`  near-clone gate: skipped — ${gate.skippedReason}\n`);
        } else if (gate.findings.length === 0) {
          ctx.stdout('  near-clone gate: no name overlap with the symbol index\n');
        }
        for (const f of gate.findings) ctx.stdout(`  near-clone WARNING: ${f.message}\n`);
      }
    }
    return { exitCode: 0 };
  },
};

function formatSuccessSummary(val: PlanValidationResult, lock: CriteriaLockCheck): string {
  const { plan, analysis, targetingWarnings, overlapWarnings } = val;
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
  // #402: advisory overlap findings. The plan validates, but completing the later
  // task changes files the earlier task's final check covers.
  lines.push(...overlapLines(overlapWarnings));
  return lines.join('\n') + '\n';
}

function overlapLines(overlaps: ReadonlyArray<LikelyFileOverlap>): string[] {
  if (overlaps.length === 0) return [];
  const lines = ['', `Overlap warnings (${overlaps.length}):`];
  for (const o of overlaps) {
    const changed = o.files.length === 1 ? 'that file' : 'those files';
    lines.push(
      `  - ${o.later} lists ${o.files.join(', ')}, which ${o.earlier} also lists; ` +
        `completing ${o.later} changes ${changed} and can make ${o.earlier}'s evidence stale.`,
    );
  }
  return lines;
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
    'A later task that lists a file an earlier task also lists surfaces as an overlap warning',
    '(#402): completing the later task can make the earlier task\'s evidence stale.',
    '',
    'Options:',
    '  --json    Output machine-readable validation result',
    '  --help    Show this message',
    '',
  ].join('\n');
}
