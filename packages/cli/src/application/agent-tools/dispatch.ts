// packages/cli/src/application/agent-tools/dispatch.ts
//
// Dispatches one typed agent tool call (item 4) to the core workflow APIs.
// Every call is validated against its contract schema first. Every outcome is
// a result, never an exception, so a host can act on any answer.

import {
  AGENT_TOOL_NAMES,
  KitNextInputSchema,
  KitPhaseInputSchema,
  KitRulesEvaluateInputSchema,
  KitRulesResolveInputSchema,
  KitStatusInputSchema,
  type AgentToolName,
} from '@agentic-sdlc-kit/contracts';
import {
  computeNextAction,
  evaluateConstitution,
  getFeatureRunState,
  listRepoFiles,
  loadRules,
  profileStacks,
  recordNextOffer,
  resolveRules,
  runTddPhase,
} from '@agentic-sdlc-kit/core';

export type AgentToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string };

export interface AgentToolContext {
  readonly projectRoot: string;
}

// The host calling a tool is an agent. The kit records it as such.
const ACTOR = { kind: 'agent' } as const;

function fail(error: string): AgentToolResult {
  return { ok: false, error };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function kitNext(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitNextInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_next: ${parsed.error.message}`);
  const res = await computeNextAction({ projectRoot: ctx.projectRoot, featureId: parsed.data.featureId });
  if (!res.ok) return fail(res.error.message);
  await recordNextOffer(ctx.projectRoot, res.value);
  return { ok: true, value: res.value };
}

async function kitPhase(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitPhaseInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_phase: ${parsed.error.message}`);
  const { featureId, taskId, phase } = parsed.data;
  const res = await runTddPhase({ featureId, projectRoot: ctx.projectRoot, taskId, phase, actor: ACTOR });
  if (!res.ok) return fail(res.error.message);
  return { ok: true, value: { featureId, taskId, phase, phaseNow: res.value.tasks[taskId]?.phase ?? null } };
}

async function kitStatus(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitStatusInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_status: ${parsed.error.message}`);
  const res = await getFeatureRunState(ctx.projectRoot, parsed.data.featureId);
  if (!res.ok) return fail(res.error.message);
  const tasks = Object.values(res.value.tasks).map((t) => ({
    taskId: t.taskId,
    phase: t.phase,
    attempts: t.records.length,
  }));
  return { ok: true, value: { featureId: parsed.data.featureId, tasks } };
}

async function kitRulesResolve(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitRulesResolveInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_rules_resolve: ${parsed.error.message}`);
  const loaded = await loadRules(ctx.projectRoot);
  if (!loaded.ok) return fail(loaded.error.message);
  const stacks = parsed.data.stacks ?? (await profileStacks(ctx.projectRoot));
  const resolved = resolveRules(loaded.value.rules.map((l) => l.rule), { files: parsed.data.files, stacks });
  if (!resolved.ok) return fail(resolved.error.message);
  return {
    ok: true,
    value: {
      rules: resolved.value.map((r) => ({
        ruleId: r.rule.id,
        title: r.rule.title,
        statement: r.rule.statement,
        mode: r.rule.mode,
        matchedFiles: r.matchedFiles,
      })),
    },
  };
}

async function kitRulesEvaluate(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitRulesEvaluateInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_rules_evaluate: ${parsed.error.message}`);
  const stacks = parsed.data.stacks ?? (await profileStacks(ctx.projectRoot));
  let files = parsed.data.files;
  if (files === undefined) {
    const listed = await listRepoFiles(ctx.projectRoot);
    if (!listed.ok) return fail(listed.error.message);
    files = listed.value;
  }
  const evaluation = await evaluateConstitution({ projectRoot: ctx.projectRoot, stacks, files });
  if (!evaluation.ok) return fail(evaluation.error.message);
  return { ok: true, value: evaluation.value };
}

export async function callAgentTool(
  name: unknown,
  input: unknown,
  ctx: AgentToolContext,
): Promise<AgentToolResult> {
  try {
    if (typeof name !== 'string' || !(AGENT_TOOL_NAMES as readonly string[]).includes(name)) {
      return fail(`unknown tool '${String(name)}'`);
    }
    switch (name as AgentToolName) {
      case 'kit_next':
        return await kitNext(input, ctx);
      case 'kit_phase':
        return await kitPhase(input, ctx);
      case 'kit_status':
        return await kitStatus(input, ctx);
      case 'kit_rules_resolve':
        return await kitRulesResolve(input, ctx);
      case 'kit_rules_evaluate':
        return await kitRulesEvaluate(input, ctx);
    }
  } catch (err) {
    return fail(messageOf(err));
  }
}
