// packages/cli/src/application/agent-tools/dispatch.ts
//
// Dispatches one typed agent tool call (item 4) to the core workflow APIs.
// Every call is validated against its contract schema first. Every outcome is
// a result, never an exception, so a host can act on any answer.
//
// The handlers live under ./dispatch/. This file routes a call to its handler.

import { AGENT_TOOL_NAMES, type AgentToolName } from '@agentic-sdlc-kit/contracts';
import { callCodeIntelligenceTool } from './code-intelligence.js';
import { callReviewTool } from './review-tools.js';
import { callEcosystemTool } from './ecosystem-tools.js';
import { callWorkTool } from './work-tools.js';
import { externalList } from './external-gateway.js';
import {
  kitAdrSearch,
  kitLearningRecord,
  kitNext,
  kitPatternsSearch,
  kitPhase,
  kitProjectContext,
  kitRulesEvaluate,
  kitRulesExplain,
  kitRulesResolve,
  kitStatus,
  kitVerificationStatus,
  externalCallTool,
} from './dispatch/core-tools.js';
import { kitWorkflow } from './dispatch/workflow.js';
import { fail, messageOf, type AgentToolContext, type AgentToolResult } from './dispatch/shared.js';

export type { AgentToolContext, AgentToolResult } from './dispatch/shared.js';

type ToolHandler = (input: unknown, ctx: AgentToolContext) => Promise<AgentToolResult>;

/** The kit tools answered by the kit's own handlers, keyed by tool name. */
const CORE_TOOLS: Partial<Record<AgentToolName, ToolHandler>> = {
  kit_next: kitNext,
  kit_phase: kitPhase,
  kit_status: kitStatus,
  kit_workflow: kitWorkflow,
  kit_rules_resolve: kitRulesResolve,
  kit_rules_evaluate: kitRulesEvaluate,
  kit_project_context: kitProjectContext,
  kit_rules_explain: kitRulesExplain,
  kit_adr_search: kitAdrSearch,
  kit_patterns_search: kitPatternsSearch,
  kit_verification_status: kitVerificationStatus,
  kit_learning_record: kitLearningRecord,
  kit_external_list: (_input, ctx) => externalList(ctx),
  kit_external_call: externalCallTool,
};

/** Tools answered by a sibling module; any name no module claims is a code-intelligence tool. */
function delegated(name: AgentToolName, input: unknown, ctx: AgentToolContext): Promise<AgentToolResult> {
  switch (name) {
    case 'kit_review_status':
    case 'kit_review_collect':
    case 'kit_review_findings':
    case 'kit_review_resolve':
      return callReviewTool(name, input, ctx.projectRoot);
    case 'kit_ecosystem_status':
      return callEcosystemTool(name, input, ctx.projectRoot);
    case 'kit_work_route':
      return callWorkTool(name, input, ctx.projectRoot);
    default:
      return callCodeIntelligenceTool(name, input, ctx);
  }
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
    const handler = CORE_TOOLS[name as AgentToolName];
    if (handler) return await handler(input, ctx);
    return await delegated(name as AgentToolName, input, ctx);
  } catch (err) {
    return fail(messageOf(err));
  }
}
