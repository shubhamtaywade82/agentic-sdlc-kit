// packages/cli/src/application/agent-tools/code-tool-definitions.ts
//
// MCP registration for the code-intelligence and gateway tools. Descriptions say what each tool
// answers and where its evidence comes from, so a host can choose the right one.

import {
  KitCodeChangedImpactInputSchema,
  KitCodeContextInputSchema,
  KitCodeExplainInputSchema,
  KitCodeGraphInputSchema,
  KitCodeHealthInputSchema,
  KitCodeImpactInputSchema,
  KitCodePathInputSchema,
  KitCodeSearchInputSchema,
  KitCodeSourceInputSchema,
  KitCodeSymbolInputSchema,
  KitExternalCallInputSchema,
  KitExternalListInputSchema,
} from '@agentic-sdlc-kit/contracts';

export const CODE_TOOL_DEFINITIONS = [
  {
    name: 'kit_code_health',
    description:
      "Whether the project's code-intelligence provider can reach rails-ai-context, with its version. Read-only.",
    inputSchema: KitCodeHealthInputSchema,
  },
  {
    name: 'kit_code_search',
    description:
      'Symbols matching a feature query. Each match says why it matched: label, file, or entrypoint. Static analysis; read-only.',
    inputSchema: KitCodeSearchInputSchema,
  },
  {
    name: 'kit_code_graph',
    description:
      'A bounded feature-flow graph slice with confidence and evidence on every edge. Static analysis; read-only.',
    inputSchema: KitCodeGraphInputSchema,
  },
  {
    name: 'kit_code_symbol',
    description: 'One symbol with its incoming and outgoing relationships. Read-only.',
    inputSchema: KitCodeSymbolInputSchema,
  },
  {
    name: 'kit_code_source',
    description:
      'A bounded source range with line numbers. Secret files and paths outside the repository are refused. Read-only.',
    inputSchema: KitCodeSourceInputSchema,
  },
  {
    name: 'kit_code_path',
    description:
      'The shortest directed relationship path between two symbols; an empty path means none exists. Read-only.',
    inputSchema: KitCodePathInputSchema,
  },
  {
    name: 'kit_code_impact',
    description:
      'Direct and transitive callers, data dependents and related tests for one symbol. Relationships are inferred from static analysis. Read-only.',
    inputSchema: KitCodeImpactInputSchema,
  },
  {
    name: 'kit_code_changed_impact',
    description:
      'The blast radius of the files you pass (the kit does not read the working tree). sourceOnly gives a quick, partial answer: confirmed direct callers and tests only. Read-only.',
    inputSchema: KitCodeChangedImpactInputSchema,
  },
  {
    name: 'kit_code_explain',
    description:
      'Why two symbols are connected: the edge, its confidence and its evidence. Read-only.',
    inputSchema: KitCodeExplainInputSchema,
  },
  {
    name: 'kit_code_context',
    description:
      'A bounded architecture pack for a feature: matches, the top symbols with their edges, callers, tests and unverified risks. Read-only.',
    inputSchema: KitCodeContextInputSchema,
  },
  {
    name: 'kit_external_list',
    description:
      'The external MCP servers and tools this project may use, with the approval each tool needs. Names only, never values. Read-only.',
    inputSchema: KitExternalListInputSchema,
  },
  {
    name: 'kit_external_call',
    description:
      'Call one granted tool on an approved external MCP server. The broker enforces the grant, the approval and the execution record.',
    inputSchema: KitExternalCallInputSchema,
  },
] as const;
