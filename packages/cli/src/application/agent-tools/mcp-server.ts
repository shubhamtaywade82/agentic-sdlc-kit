// packages/cli/src/application/agent-tools/mcp-server.ts
//
// Serves the agent tool surface over the Model Context Protocol (item 4).
//
// Each tool's input schema is the strict contract schema, so the protocol layer
// refuses an unrecognized key before any handler runs. The handler then calls
// callAgentTool, which validates the same schema again, so the two layers agree.
// stdout carries the protocol only, so nothing here writes to it.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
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
  KitLearningRecordInputSchema,
} from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../version.js';
import { callAgentTool, type AgentToolContext } from './dispatch.js';

const TOOLS = [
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
] as const;

function textResult(text: string, isError: boolean) {
  return { content: [{ type: 'text' as const, text }], isError };
}

export function createAgentToolServer(ctx: AgentToolContext): McpServer {
  const server = new McpServer({ name: 'agentic-sdlc-kit', version: VERSION });
  for (const tool of TOOLS) {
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
 * Serve the tools on stdio until the host closes the connection. The promise
 * resolves on close, not on connect: the CLI exits as soon as a command's
 * promise settles, which would end the session before any request arrives.
 */
export function serveAgentTools(ctx: AgentToolContext): Promise<void> {
  const server = createAgentToolServer(ctx);
  const transport = new StdioServerTransport();
  return new Promise<void>((resolve, reject) => {
    transport.onclose = () => resolve();
    transport.onerror = (err) => reject(err);
    server.connect(transport).catch(reject);
  });
}
