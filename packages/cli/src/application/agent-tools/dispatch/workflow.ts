// packages/cli/src/application/agent-tools/dispatch/workflow.ts
//
// The kit_workflow tool: start, status, advance and finalize a governed feature run.

import { KitWorkflowInputSchema } from '@agentic-sdlc-kit/contracts';
import {
  computeNextAction,
  finalizeFeatureRun,
  getFeatureRunState,
  recordNextOffer,
  runTddPhase,
  startFeatureRun,
} from '@agentic-sdlc-kit/core';
import { ACTOR, fail, type AgentToolContext, type AgentToolResult } from './shared.js';

async function workflowStart(featureId: string, ctx: AgentToolContext): Promise<AgentToolResult> {
  const res = await startFeatureRun({ featureId, projectRoot: ctx.projectRoot, actor: ACTOR });
  if (!res.ok) return fail(res.error.message);
  const next = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
  if (!next.ok) return fail(next.error.message);
  await recordNextOffer(ctx.projectRoot, next.value);
  return { ok: true, value: { featureId, operation: 'start', state: res.value, next: next.value } };
}

async function workflowStatus(featureId: string, ctx: AgentToolContext): Promise<AgentToolResult> {
  const stateRes = await getFeatureRunState(ctx.projectRoot, featureId);
  if (!stateRes.ok) return fail(stateRes.error.message);
  const next = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
  if (!next.ok) return fail(next.error.message);
  return { ok: true, value: { featureId, operation: 'status', state: stateRes.value, next: next.value } };
}

async function workflowAdvance(featureId: string, ctx: AgentToolContext): Promise<AgentToolResult> {
  const next = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
  if (!next.ok) return fail(next.error.message);
  const action = next.value;
  if (action.taskId && action.phase) {
    const phaseRes = await runTddPhase({ featureId, projectRoot: ctx.projectRoot, taskId: action.taskId, phase: action.phase as 'red' | 'green' | 'refactor' | 'baseline', actor: ACTOR });
    if (!phaseRes.ok) return fail(phaseRes.error.message);
  }
  const after = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
  if (!after.ok) return fail(after.error.message);
  await recordNextOffer(ctx.projectRoot, after.value);
  return { ok: true, value: { featureId, operation: 'advance', next: after.value } };
}

async function workflowFinalize(featureId: string, ctx: AgentToolContext): Promise<AgentToolResult> {
  const res = await finalizeFeatureRun({ featureId, projectRoot: ctx.projectRoot, actor: ACTOR });
  if (!res.ok) return fail(res.error.message);
  return { ok: true, value: { featureId, operation: 'finalize', report: res.value } };
}

export async function kitWorkflow(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitWorkflowInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_workflow: ${parsed.error.message}`);
  const { featureId, operation } = parsed.data;
  if (operation === 'start') return workflowStart(featureId, ctx);
  if (operation === 'status') return workflowStatus(featureId, ctx);
  if (operation === 'advance') return workflowAdvance(featureId, ctx);
  if (operation === 'finalize') return workflowFinalize(featureId, ctx);
  return fail(`unknown operation: ${operation}`);
}
