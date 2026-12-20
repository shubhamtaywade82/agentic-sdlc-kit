// packages/cli/src/application/agent-tools/dispatch.ts
//
// Dispatches one typed agent tool call (item 4) to the core workflow APIs.
// Every call is validated against its contract schema first. Every outcome is
// a result, never an exception, so a host can act on any answer.

import {
  AGENT_TOOL_NAMES,
  KitExternalCallInputSchema,
  KitNextInputSchema,
  KitPhaseInputSchema,
  KitProjectContextInputSchema,
  KitWorkflowInputSchema,
  KitRulesEvaluateInputSchema,
  KitRulesExplainInputSchema,
  KitRulesResolveInputSchema,
  KitSearchInputSchema,
  KitStatusInputSchema,
  KitLearningRecordInputSchema,
  KitVerificationStatusInputSchema,
  type AgentToolName,
} from '@agentic-sdlc-kit/contracts';
import {
  computeNextAction,
  evaluateConstitution,
  explainRule,
  finalizeFeatureRun,
  getFeatureRunState,
  appendLearningEvent,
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
  startFeatureRun,
} from '@agentic-sdlc-kit/core';

import { constitutionAdapters } from '../rule-adapters/index.js';
import { callCodeIntelligenceTool } from './code-intelligence.js';
import { callReviewTool } from './review-tools.js';
import { callEcosystemTool } from './ecosystem-tools.js';
import { callWorkTool } from './work-tools.js';
import type { RegistryLocation } from '../external-mcp/index.js';
import { externalCall, externalList } from './external-gateway.js';

const SEARCH_LIMIT = 25;

function matches(query: string | undefined, fields: readonly string[]): boolean {
  if (query === undefined || query.trim() === '') return true;
  const needle = query.toLowerCase();
  return fields.some((f) => f.toLowerCase().includes(needle));
}

export type AgentToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string };

export interface AgentToolContext {
  readonly projectRoot: string;
  /** Where the user registry lives. Undefined means the user's own configuration directory. */
  readonly registry?: RegistryLocation;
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

async function kitWorkflow(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitWorkflowInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_workflow: ${parsed.error.message}`);
  const { featureId, operation } = parsed.data;
  if (operation === 'start') {
    const res = await startFeatureRun({ featureId, projectRoot: ctx.projectRoot, actor: ACTOR });
    if (!res.ok) return fail(res.error.message);
    const next = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
    if (!next.ok) return fail(next.error.message);
    await recordNextOffer(ctx.projectRoot, next.value);
    return { ok: true, value: { featureId, operation, state: res.value, next: next.value } };
  }
  if (operation === 'status') {
    const stateRes = await getFeatureRunState(ctx.projectRoot, featureId);
    if (!stateRes.ok) return fail(stateRes.error.message);
    const next = await computeNextAction({ projectRoot: ctx.projectRoot, featureId });
    if (!next.ok) return fail(next.error.message);
    return { ok: true, value: { featureId, operation, state: stateRes.value, next: next.value } };
  }
  if (operation === 'advance') {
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
    return { ok: true, value: { featureId, operation, next: after.value } };
  }
  if (operation === 'finalize') {
    const res = await finalizeFeatureRun({ featureId, projectRoot: ctx.projectRoot, actor: ACTOR });
    if (!res.ok) return fail(res.error.message);
    return { ok: true, value: { featureId, operation, report: res.value } };
  }
  return fail(`unknown operation: ${operation}`);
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
  const evaluation = await evaluateConstitution({
    projectRoot: ctx.projectRoot,
    stacks,
    files,
    adapters: constitutionAdapters(),
  });
  if (!evaluation.ok) return fail(evaluation.error.message);
  return { ok: true, value: evaluation.value };
}

async function kitProjectContext(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitProjectContextInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_project_context: ${parsed.error.message}`);
  const res = await projectContext(ctx.projectRoot, { ...parsed.data, adapters: constitutionAdapters() });
  return res.ok ? { ok: true, value: res.value } : fail(res.error.message);
}

async function kitRulesExplain(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitRulesExplainInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_rules_explain: ${parsed.error.message}`);
  const res = await explainRule(ctx.projectRoot, parsed.data.ruleId);
  return res.ok ? { ok: true, value: res.value } : fail(res.error.message);
}

async function kitAdrSearch(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitSearchInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_adr_search: ${parsed.error.message}`);
  const records = await listDecisionRecords(ctx.projectRoot);
  const hits = records
    .filter((r) => matches(parsed.data.query, [r.id, r.title]))
    .slice(0, SEARCH_LIMIT);
  return { ok: true, value: { decisions: hits } };
}

async function kitPatternsSearch(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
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

async function externalCallTool(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitExternalCallInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_external_call: ${parsed.error.message}`);
  return externalCall(ctx, parsed.data);
}

async function kitLearningRecord(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitLearningRecordInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_learning_record: ${parsed.error.message}`);
  const res = await appendLearningEvent(ctx.projectRoot, parsed.data);
  return res.ok ? { ok: true, value: { recorded: res.value.id } } : fail(res.error.message);
}

async function kitVerificationStatus(input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  const parsed = KitVerificationStatusInputSchema.safeParse(input);
  if (!parsed.success) return fail(`invalid input for kit_verification_status: ${parsed.error.message}`);
  const res = await readLastVerify(ctx.projectRoot);
  return res.ok ? { ok: true, value: { report: res.value } } : fail(res.error.message);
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
      case 'kit_workflow':
        return await kitWorkflow(input, ctx);
      case 'kit_rules_resolve':
        return await kitRulesResolve(input, ctx);
      case 'kit_rules_evaluate':
        return await kitRulesEvaluate(input, ctx);
      case 'kit_project_context':
        return await kitProjectContext(input, ctx);
      case 'kit_rules_explain':
        return await kitRulesExplain(input, ctx);
      case 'kit_adr_search':
        return await kitAdrSearch(input, ctx);
      case 'kit_patterns_search':
        return await kitPatternsSearch(input, ctx);
      case 'kit_verification_status':
        return await kitVerificationStatus(input, ctx);
      case 'kit_learning_record':
        return await kitLearningRecord(input, ctx);
      case 'kit_external_list':
        return await externalList(ctx);
      case 'kit_external_call':
        return await externalCallTool(input, ctx);
      case 'kit_review_status':
      case 'kit_review_collect':
      case 'kit_review_findings':
      case 'kit_review_resolve':
        return await callReviewTool(name, input, ctx.projectRoot);
      case 'kit_ecosystem_status':
        return await callEcosystemTool(name, input, ctx.projectRoot);
      case 'kit_work_route':
        return await callWorkTool(name, input, ctx.projectRoot);
      default:
        return await callCodeIntelligenceTool(name, input, ctx);
    }
  } catch (err) {
    return fail(messageOf(err));
  }
}
