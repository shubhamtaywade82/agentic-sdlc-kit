// packages/cli/src/application/agent-tools/dispatch/core-tools.ts
//
// The kit_* tools that read or change the kit's own state: next action, phases, status, rules,
// project context, decision and pattern search, external calls, learning and verification status.

import {
  KitExternalCallInputSchema,
  KitLearningRecordInputSchema,
  KitNextInputSchema,
  KitPhaseInputSchema,
  KitProjectContextInputSchema,
  KitRulesEvaluateInputSchema,
  KitRulesExplainInputSchema,
  KitRulesResolveInputSchema,
  KitSearchInputSchema,
  KitStatusInputSchema,
  KitVerificationStatusInputSchema,
} from '@agentic-sdlc-kit/contracts';
import {
  appendLearningEvent,
  computeNextAction,
  evaluateConstitution,
  explainRule,
  getFeatureRunState,
  listDecisionRecords,
  listRepoFiles,
  loadPatterns,
  loadRules,
  profileStacks,
  projectContext,
  readLastVerify,
  recordNextOffer,
  resolveRules,
  runTddPhase,
} from '@agentic-sdlc-kit/core';

import { constitutionAdapters } from '../../rule-adapters/index.js';
import { externalCall } from '../external-gateway.js';
import { ACTOR, fail, matches, SEARCH_LIMIT, type AgentToolContext, type AgentToolResult } from './shared.js';

export async function kitNext(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitNextInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_next: ${parsed.error.message}`);
  const res = await computeNextAction({ projectRoot: ctx.projectRoot, featureId: parsed.data.featureId });
  if (!res.ok) return fail(res.error.message);
  await recordNextOffer(ctx.projectRoot, res.value);
  return { ok: true, value: res.value };
}

export async function kitPhase(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitPhaseInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_phase: ${parsed.error.message}`);
  const { featureId, taskId, phase } = parsed.data;
  const res = await runTddPhase({ featureId, projectRoot: ctx.projectRoot, taskId, phase, actor: ACTOR });
  if (!res.ok) return fail(res.error.message);
  return { ok: true, value: { featureId, taskId, phase, phaseNow: res.value.tasks[taskId]?.phase ?? null } };
}

export async function kitStatus(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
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

export async function kitRulesResolve(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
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

export async function kitRulesEvaluate(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitRulesEvaluateInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_rules_evaluate: ${parsed.error.message}`);
  const stacks = parsed.data.stacks ?? (await profileStacks(ctx.projectRoot));
  let files = parsed.data.files;
  if (files === undefined) {
    const listed = await listRepoFiles(ctx.projectRoot);
    if (!listed.ok) return fail(listed.error.message);
    files = listed.value;
  }
  const evaluation = await evaluateConstitution({
    projectRoot: ctx.projectRoot,
    stacks,
    files,
    adapters: constitutionAdapters(),
  });
  if (!evaluation.ok) return fail(evaluation.error.message);
  return { ok: true, value: evaluation.value };
}

export async function kitProjectContext(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitProjectContextInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_project_context: ${parsed.error.message}`);
  const res = await projectContext(ctx.projectRoot, { ...parsed.data, adapters: constitutionAdapters() });
  return res.ok ? { ok: true, value: res.value } : fail(res.error.message);
}

export async function kitRulesExplain(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitRulesExplainInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_rules_explain: ${parsed.error.message}`);
  const res = await explainRule(ctx.projectRoot, parsed.data.ruleId);
  return res.ok ? { ok: true, value: res.value } : fail(res.error.message);
}

export async function kitAdrSearch(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitSearchInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_adr_search: ${parsed.error.message}`);
  const records = await listDecisionRecords(ctx.projectRoot);
  const hits = records
    .filter((r) => matches(parsed.data.query, [r.id, r.title]))
    .slice(0, SEARCH_LIMIT);
  return { ok: true, value: { decisions: hits } };
}

export async function kitPatternsSearch(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitSearchInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_patterns_search: ${parsed.error.message}`);
  const loaded = await loadPatterns(ctx.projectRoot);
  if (!loaded.ok) return fail(loaded.error.message);
  const hits = loaded.value
    .filter((p) => matches(parsed.data.query, [p.id, p.name, p.problem]))
    .slice(0, SEARCH_LIMIT)
    .map((p) => ({ id: p.id, name: p.name, problem: p.problem, whenToUse: p.whenToUse }));
  return { ok: true, value: { patterns: hits } };
}

export async function externalCallTool(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitExternalCallInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_external_call: ${parsed.error.message}`);
  return externalCall(ctx, parsed.data);
}

export async function kitLearningRecord(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitLearningRecordInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_learning_record: ${parsed.error.message}`);
  const res = await appendLearningEvent(ctx.projectRoot, parsed.data);
  return res.ok ? { ok: true, value: { recorded: res.value.id } } : fail(res.error.message);
}

export async function kitVerificationStatus(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitVerificationStatusInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_verification_status: ${parsed.error.message}`);
  const res = await readLastVerify(ctx.projectRoot);
  return res.ok ? { ok: true, value: { report: res.value } } : fail(res.error.message);
}
