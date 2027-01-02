// packages/cli/src/application/agent-tools/mcp-server.ts
//
// Serves the agent tool surface over the Model Context Protocol (item 4), on the
// official TypeScript SDK v2 (ADR-0029).
//
// Each tool's input schema is the strict contract schema, so the protocol layer
// refuses an unrecognized key before any handler runs. The handler then calls
// callAgentTool, which validates the same schema again, so the two layers agree.
// stdout carries the protocol only, so nothing here writes to it.

import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  inputRequired,
  McpServer,
  type ClientCapabilities,
  type ServerContext,
} from '@modelcontextprotocol/server';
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
  KitElicitExemptInputSchema,
  KitAcceptChangesInputSchema,
  KitApproveRedExceptionInputSchema,
  KitReviewWaiveInputSchema,
  KitLessonDecideInputSchema,
  KitTuneDecideInputSchema,
  KitAdminActionInputSchema,
  KitApprovalsAddInputSchema,
  KitSubmitApprovalInputSchema,
} from '@agentic-sdlc-kit/contracts';
import { escapeControls, type ApprovalGrant } from '@agentic-sdlc-kit/core';
import { VERSION } from '../version.js';
import { callAgentTool, type AgentToolContext } from './dispatch.js';
import { CODE_TOOL_DEFINITIONS } from './code-tool-definitions.js';
import {
  runKitElicit,
  runKitElicitExempt,
  runKitAcceptChanges,
  runKitApproveRedException,
  runKitReviewWaive,
  runKitLessonDecide,
  runKitTuneDecide,
  runKitAdminAction,
  runKitSubmitApproval,
  type ApprovalToolResult,
  type ToolContextLike,
} from './human-approval-tools.js';
import type { OpenRequests } from './relayed-answers.js';
import type { Unasked } from './clarification-choices.js';
import { runKitApprovalsAdd } from './approvals-add-tool.js';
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
    description: 'Collect clarification answers for a feature. Pass `drafts` with what the ticket says about the users, the done outcome and the rollback; the user is shown them and asked the rest. `recommendations` (question id to answer, commas between several) are shown with those questions, and the user may pick to continue with them. A proposed question with `multiSelect: true` takes several options. Give one about auth, production, the schema or data its `riskTags`: it is then asked even after "don\'t ask again". Returns needs_human when the host cannot ask.',
    inputSchema: KitElicitInputSchema,
  },
  {
    name: 'kit_elicit_exempt',
    description: 'Exempt a legacy feature from clarification through one in-session approval or an exact-name grant.',
    inputSchema: KitElicitExemptInputSchema,
  },
  {
    name: 'kit_accept_changes',
    description: 'Accept criteria changes for a feature through in-session MCP elicitation. Returns needs_human when declined or unavailable.',
    inputSchema: KitAcceptChangesInputSchema,
  },
  {
    name: 'kit_approve_red_exception',
    description: 'Approve a Red exception for a task through in-session MCP elicitation. In autonomous mode pass `basis`; Kit decides on it, or asks when it does not hold.',
    inputSchema: KitApproveRedExceptionInputSchema,
  },
  {
    name: 'kit_review_waive',
    description: 'Waive a review finding through in-session MCP elicitation. In autonomous mode pass `basis`; Kit decides on it, or asks when it does not hold.',
    inputSchema: KitReviewWaiveInputSchema,
  },
  {
    name: 'kit_lesson_decide',
    description: 'Activate, encode, or reject a protected lesson. Encoding asks the user. Activating returns a `notice` to show the user.',
    inputSchema: KitLessonDecideInputSchema,
  },
  {
    name: 'kit_tune_decide',
    description: 'Apply, reject, keep, or revert a tuning proposal. Applying and keeping ask the user.',
    inputSchema: KitTuneDecideInputSchema,
  },
  {
    name: 'kit_admin_action',
    description: 'Run a high-impact Kit admin command (verdict-key-rotate, bootstrap, config-init, mod-profile) after in-session approval, typed for the first two.',
    inputSchema: KitAdminActionInputSchema,
  },
  {
    name: 'kit_approvals_add',
    description:
      'Add a standing approval (`kit approvals add`). The user types a phrase naming the pattern; nothing else, a standing approval included, answers for them.',
    inputSchema: KitApprovalsAddInputSchema,
  },
  {
    name: 'kit_submit_approval',
    description: 'OpenCode, Cursor and Antigravity, without forms: bring back the answer the user gave you to the question in a Kit result’s `interaction`. It is recorded as relayed. Refuses on every other host, and no project setting changes that.',
    inputSchema: KitSubmitApprovalInputSchema,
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

const APPROVAL_TOOLS = new Set([
  'kit_elicit',
  'kit_elicit_exempt',
  'kit_accept_changes',
  'kit_approve_red_exception',
  'kit_review_waive',
  'kit_lesson_decide',
  'kit_tune_decide',
  'kit_admin_action',
  'kit_approvals_add',
  'kit_submit_approval',
]);

async function dispatchApprovalTool(
  name: string,
  a: Record<string, unknown>,
  ectx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  if (name === 'kit_elicit') return runKitElicit(a as Parameters<typeof runKitElicit>[0], ectx, projectRoot);
  // The SDK has checked each tool's input against its schema, so the fields go through as they came.
  if (name === 'kit_elicit_exempt') return runKitElicitExempt(a as Parameters<typeof runKitElicitExempt>[0], ectx, projectRoot);
  if (name === 'kit_accept_changes') return runKitAcceptChanges(a as Parameters<typeof runKitAcceptChanges>[0], ectx, projectRoot);
  if (name === 'kit_approve_red_exception') return runKitApproveRedException(a as Parameters<typeof runKitApproveRedException>[0], ectx, projectRoot);
  if (name === 'kit_review_waive') return runKitReviewWaive(a as Parameters<typeof runKitReviewWaive>[0], ectx, projectRoot);
  if (name === 'kit_lesson_decide') return runKitLessonDecide(a as Parameters<typeof runKitLessonDecide>[0], ectx, projectRoot);
  if (name === 'kit_tune_decide') return runKitTuneDecide(a as Parameters<typeof runKitTuneDecide>[0], ectx, projectRoot);
  if (name === 'kit_admin_action') return runKitAdminAction(a as Parameters<typeof runKitAdminAction>[0], ectx, projectRoot);
  if (name === 'kit_approvals_add') return runKitApprovalsAdd({ pattern: String(a.pattern) }, ectx, projectRoot);
  return runKitSubmitApproval(a as Parameters<typeof runKitSubmitApproval>[0], ectx, (call, again) =>
    dispatchApprovalTool(call.name, call.args, again, projectRoot),
  );
}

/** A client that declares elicitation without naming a mode supports forms (MCP specification). */
function showsForms(capabilities: ClientCapabilities | undefined): boolean {
  const elicitation = capabilities?.elicitation;
  return elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined);
}

interface ApprovalSession {
  readonly sessionGrants: ApprovalGrant[];
  readonly declined: Set<string>;
  readonly asked: Map<string, number>;
  readonly openRequests: OpenRequests;
  readonly formUnshown: Set<string>;
  readonly unasked: Unasked;
}

/**
 * The host as this call sees it. On the 2026-07-28 revision the client states its name and
 * capabilities on every request; on earlier ones it did so once, when it connected.
 */
function approvalContext(server: McpServer, call: ServerContext, session: ApprovalSession): ToolContextLike {
  const { inputResponses, requestState } = call.mcpReq;
  // The SDK surfaces the envelope untyped, as received.
  const envelope = (call.mcpReq.envelope ?? {}) as {
    [CLIENT_INFO_META_KEY]?: { name?: string };
    [CLIENT_CAPABILITIES_META_KEY]?: ClientCapabilities;
  };
  const clientName = (envelope[CLIENT_INFO_META_KEY] ?? server.server.getClientVersion())?.name;
  const declared = showsForms(envelope[CLIENT_CAPABILITIES_META_KEY] ?? server.server.getClientCapabilities());
  return {
    ...session,
    canElicit: declared && !(clientName !== undefined && session.formUnshown.has(clientName)),
    round: Number.parseInt(requestState<string>() ?? '0', 10) || 0,
    ...(inputResponses ? { inputResponses } : {}),
    ...(clientName ? { clientName } : {}),
  };
}

/** What the host gets back: a question to show the user, or the outcome. */
function approvalReply(result: ApprovalToolResult, round: number) {
  if ('inputRequired' in result) {
    const { key, message, requestedSchema } = result.inputRequired;
    return inputRequired({
      inputRequests: { [key]: inputRequired.elicit({ message, requestedSchema }) },
      requestState: String(round + 1),
    });
  }
  if ('needsHuman' in result) return textResult(JSON.stringify(result, null, 2), false);
  return result.ok ? textResult(JSON.stringify(result.value, null, 2), false) : textResult(result.error, true);
}

export function createAgentToolServer(ctx: AgentToolContext): McpServer {
  // One round more than kit_elicit asks, so its own limit answers first.
  const server = new McpServer({ name: 'agentic-sdlc-kit', version: VERSION }, { inputRequired: { maxRounds: 10 } });
  const session: ApprovalSession = {
    sessionGrants: [],
    declined: new Set(),
    asked: new Map(),
    openRequests: new Map(),
    formUnshown: new Set(),
    unasked: new Map(),
  };
  for (const tool of TOOLS) {
    if (APPROVAL_TOOLS.has(tool.name)) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema },
        async (args: unknown, call: ServerContext) => {
          const input = args as Record<string, unknown>;
          const ectx = { ...approvalContext(server, call, session), call: { name: tool.name, args: input } };
          const result = await dispatchApprovalTool(tool.name, input, ectx, ctx.projectRoot);
          return approvalReply(result, ectx.round ?? 0);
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
