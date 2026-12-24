// packages/cli/src/application/agent-tools/mcp-server.ts
//
// Serves the agent tool surface over the Model Context Protocol (item 4), on the
// official TypeScript SDK v2 (ADR-0029).
//
// Each tool's input schema is the strict contract schema, so the protocol layer
// refuses an unrecognized key before any handler runs. The handler then calls
// callAgentTool, which validates the same schema again, so the two layers agree.
// stdout carries the protocol only, so nothing here writes to it.

import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import {
  KitNextInputSchema,
  KitPhaseInputSchema,
  KitProjectContextInputSchema,
  KitRulesEvaluateInputSchema,
  KitRulesExplainInputSchema,
  KitRulesResolveInputSchema,
  KitSearchInputSchema,
  KitStatusInputSchema,
  KitVerificationStatusInputSchema,
  KitWorkflowInputSchema,
  KitLearningRecordInputSchema,
  KitElicitInputSchema,
  KitAcceptChangesInputSchema,
  KitApproveRedExceptionInputSchema,
  KitReviewWaiveInputSchema,
} from '@agentic-sdlc-kit/contracts';
import { escapeControls } from '@agentic-sdlc-kit/core';
import { VERSION } from '../version.js';
import { callAgentTool, type AgentToolContext } from './dispatch.js';
import { CODE_TOOL_DEFINITIONS } from './code-tool-definitions.js';
import {
  runKitElicit,
  runKitAcceptChanges,
  runKitApproveRedException,
  runKitReviewWaive,
} from './human-approval-tools.js';
import { REVIEW_TOOL_DEFINITIONS } from './review-tools.js';
import { ECOSYSTEM_TOOL_DEFINITIONS } from './ecosystem-tools.js';
import { WORK_TOOL_DEFINITIONS } from './work-tools.js';

// The single list the server registers. The drift test in mcp-server.test.ts holds
// it equal to AGENT_TOOL_NAMES, and the README to both.
export const TOOLS = [
  {
    name: 'kit_next',
    description:
      'The next protocol action for a feature run: what to do, against which task, and feedback on the last rejected attempt when one applies.',
    inputSchema: KitNextInputSchema,
  },
  {
    name: 'kit_phase',
    description:
      "Run one TDD phase (red, green or refactor) for a task. The kit runs the plan's own verification command and records the verdict. It never accepts a command.",
    inputSchema: KitPhaseInputSchema,
  },
  {
    name: 'kit_status',
    description: 'The state of each task in a feature run: its phase and how many attempts it has had.',
    inputSchema: KitStatusInputSchema,
  },
  {
    name: 'kit_workflow',
    description: 'High-level workflow facade: start, advance, status, finalize. Derives permitted actions from core state.',
    inputSchema: KitWorkflowInputSchema,
  },
  {
    name: 'kit_rules_resolve',
    description:
      'The engineering rules that apply to the given repository-relative files, with the files each rule matched. Read-only.',
    inputSchema: KitRulesResolveInputSchema,
  },
  {
    name: 'kit_rules_evaluate',
    description:
      'Evaluate the project constitution (ADR-0023) over the given files, or the whole repository. Returns per-rule outcomes and the gate status. Read-only.',
    inputSchema: KitRulesEvaluateInputSchema,
  },
  {
    name: 'kit_project_context',
    description:
      'Task-scoped project context for the given files: applicable rules, the constitution gate, patterns, decision titles and the last verification. Read-only.',
    inputSchema: KitProjectContextInputSchema,
  },
  {
    name: 'kit_rules_explain',
    description:
      'One engineering rule: its statement, scope, where it came from in git history, and what it applies to. Read-only.',
    inputSchema: KitRulesExplainInputSchema,
  },
  {
    name: 'kit_adr_search',
    description: 'Architecture decision records whose id or title matches the query. Read-only.',
    inputSchema: KitSearchInputSchema,
  },
  {
    name: 'kit_patterns_search',
    description: 'Project design patterns whose id, name or problem matches the query. Read-only.',
    inputSchema: KitSearchInputSchema,
  },
  {
    name: 'kit_verification_status',
    description: 'The most recent recorded kit verify report in this checkout, or null. Read-only.',
    inputSchema: KitVerificationStatusInputSchema,
  },
  {
    name: 'kit_learning_record',
    description:
      'Record one privacy-safe learning event: outcome, identifiers, repository paths and counts. Free text is refused by the schema. Writes to the kit state directory.',
    inputSchema: KitLearningRecordInputSchema,
  },
  {
    name: 'kit_elicit',
    description: 'Collect clarification answers for a feature through in-session MCP elicitation. Returns needs_human when elicitation is unavailable.',
    inputSchema: KitElicitInputSchema,
  },
  {
    name: 'kit_accept_changes',
    description: 'Accept criteria changes for a feature through in-session MCP elicitation. Returns needs_human when declined or unavailable.',
    inputSchema: KitAcceptChangesInputSchema,
  },
  {
    name: 'kit_approve_red_exception',
    description: 'Approve a Red exception for a task through in-session MCP elicitation.',
    inputSchema: KitApproveRedExceptionInputSchema,
  },
  {
    name: 'kit_review_waive',
    description: 'Waive a review finding through in-session MCP elicitation.',
    inputSchema: KitReviewWaiveInputSchema,
  },
  ...CODE_TOOL_DEFINITIONS,
  ...REVIEW_TOOL_DEFINITIONS,
  ...ECOSYSTEM_TOOL_DEFINITIONS,
  ...WORK_TOOL_DEFINITIONS,
] as const;

// Only errors are spelled out: success text is JSON, whose structural newlines must stay raw.
function textResult(text: string, isError: boolean) {
  const shown = isError ? escapeControls(text) : text;
  return { content: [{ type: 'text' as const, text: shown }], isError };
}

export function createAgentToolServer(ctx: AgentToolContext): McpServer {
  const server = new McpServer({ name: 'agentic-sdlc-kit', version: VERSION });
  const APPROVAL_TOOLS = new Set(['kit_elicit', 'kit_accept_changes', 'kit_approve_red_exception', 'kit_review_waive']);
  for (const tool of TOOLS) {
    if (APPROVAL_TOOLS.has(tool.name)) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema },
        async (args: unknown, serverCtx: unknown) => {
          const a = args as Record<string, unknown>;
          const ectx = { mcpReq: (serverCtx as { mcpReq?: { elicitInput?: (p: unknown) => Promise<unknown> } })?.mcpReq };
          let result: { ok?: boolean; error?: string; needsHuman?: boolean; reason?: string; value?: unknown };
          if (tool.name === 'kit_elicit') {
            result = await runKitElicit({ featureId: String(a.featureId) }, ectx, ctx.projectRoot);
          } else if (tool.name === 'kit_accept_changes') {
            result = await runKitAcceptChanges({ featureId: String(a.featureId) }, ectx, ctx.projectRoot);
          } else if (tool.name === 'kit_approve_red_exception') {
            result = await runKitApproveRedException({ featureId: String(a.featureId), taskId: String(a.taskId) }, ectx, ctx.projectRoot);
          } else {
            result = await runKitReviewWaive({ runId: String(a.runId), findingId: String(a.findingId) }, ectx, ctx.projectRoot);
          }
          if (result.needsHuman) return textResult(JSON.stringify({ needsHuman: true, reason: result.reason }, null, 2), false);
          return result.ok
            ? textResult(JSON.stringify(result.value, null, 2), false)
            : textResult(result.error ?? 'error', true);
        },
      );
      continue;
    }
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      async (args: unknown) => {
        const result = await callAgentTool(tool.name, args, ctx);
        return result.ok
          ? textResult(JSON.stringify(result.value, null, 2), false)
          : textResult(result.error, true);
      },
    );
  }
  return server;
}

/**
 * Serve the tools on stdio until the host closes stdin. The promise resolves on
 * close, not on start: the CLI exits as soon as a command's promise settles, which
 * would end the session before any request arrives.
 *
 * serveStdio installs its own onclose on the transport, so the close hook is
 * chained after it rather than set before it.
 */
export function serveAgentTools(ctx: AgentToolContext): Promise<void> {
  const transport = new StdioServerTransport();
  serveStdio(() => createAgentToolServer(ctx), {
    transport,
    onerror: (err) => process.stderr.write(`kit mcp: ${err.message}\n`),
  });
  return new Promise<void>((resolve) => {
    const served = transport.onclose;
    transport.onclose = () => {
      served?.();
      resolve();
    };
  });
}
