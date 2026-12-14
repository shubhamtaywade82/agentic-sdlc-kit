// packages/cli/src/commands/feature/tdd.ts
//
// The TDD phase actions: red, green and refactor record one verification
// each; strength runs the optional mutation-score stage (ADR-0022).

import { runStrengthPhase, runTddPhase } from '@agentic-sdlc-kit/core';
import type { CommandResult } from '../types.js';
import { formatPhaseMessage, strengthText } from './formats.js';
import { fail } from './output.js';
import type { Invocation, Phase } from './types.js';

export async function runPhase(inv: Invocation, phase: Phase, taskId: string | undefined): Promise<CommandResult> {
  const { ctx, root, featureId, isJson, actor } = inv;
  if (!taskId)
    return fail(
      ctx,
      `phase '${phase}' requires a task id (see \`kit feature ${featureId} status\`)`,
    );
  const res = await runTddPhase({ featureId, projectRoot: root, taskId, phase, actor });
  if (!res.ok) return fail(ctx, res.error.message);
  if (isJson) {
    ctx.stdout(JSON.stringify(res.value, null, 2) + '\n');
    return { exitCode: 0 };
  }
  ctx.stdout(formatPhaseMessage(featureId, taskId, phase));
  return { exitCode: 0 };
}

/**
 * `kit feature <id> strength <task-id>` (ADR-0022): run the optional
 * mutation-score measurement for a completed task and record it as
 * journal + persisted evidence. The gate decision is reported; blocking
 * happens at verify when gateMode is enforce.
 */
export async function runStrength(inv: Invocation, taskId: string | undefined): Promise<CommandResult> {
  const { ctx, root, featureId, isJson, actor } = inv;
  if (!taskId) {
    return fail(ctx, `strength requires a task id (see \`kit feature ${featureId} status\`)`);
  }
  const res = await runStrengthPhase({ featureId, projectRoot: root, taskId, actor });
  if (!res.ok) return fail(ctx, res.error.message);
  if (isJson) {
    const payload = { taskId, strength: res.value.evidence, gateBlocked: res.value.blocked };
    ctx.stdout(JSON.stringify(payload, null, 2) + '\n');
    return { exitCode: 0 };
  }
  ctx.stdout(strengthText(featureId, taskId, res.value));
  return { exitCode: 0 };
}
