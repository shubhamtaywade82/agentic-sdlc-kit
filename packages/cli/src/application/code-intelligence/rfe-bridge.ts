// packages/cli/src/application/code-intelligence/rfe-bridge.ts
//
// Bridges @agentic-sdlc-kit/core's SDK-free RailsFlowExplorerProvider to the CLI's
// ADR-0029 external-mcp tool broker (`callExternalTool`), keeping MCP SDK imports
// strictly confined to packages/cli/src/application/external-mcp/.

import type {
  CodeIntelligenceToolCaller,
  ExternalMcpServer,
  ProjectProfile,
} from '@agentic-sdlc-kit/contracts';
import { ExternalMcpServerSchema } from '@agentic-sdlc-kit/contracts';
import { RailsFlowExplorerProvider } from '@agentic-sdlc-kit/core';
import { callExternalTool } from '../external-mcp/index.js';

export const RFE_READ_ONLY_TOOLS = [
  'rfe_list_repositories',
  'rfe_search_feature',
  'rfe_get_feature_graph',
  'rfe_get_symbol',
  'rfe_get_source',
  'rfe_find_path',
  'rfe_impact_analysis',
  'rfe_explain_edge',
  'rfe_get_changed_impact',
  'rfe_refresh_graph',
] as const;

/** Build an ExternalMcpServer configuration granting read-only access to all 10 rfe_* tools. */
export function defaultRfeMcpServerConfig(options?: {
  readonly serverId?: string;
  readonly command?: string;
  readonly args?: readonly string[];
}): ExternalMcpServer {
  return ExternalMcpServerSchema.parse({
    id: options?.serverId ?? 'rails-flow-explorer',
    enabled: true,
    command: options?.command ?? 'rfe-mcp',
    args: [...(options?.args ?? ['--transport', 'stdio'])],
    envAllowlist: [],
    protocol: 'legacy',
    timeoutMs: 30_000,
    maxInputBytes: 16_384,
    maxOutputBytes: 262_144,
    tools: RFE_READ_ONLY_TOOLS.map((name) => ({
      name,
      capability: 'repository.read',
    })),
  });
}

/** Wrap the ADR-0029 external MCP broker as a typed JSON CodeIntelligenceToolCaller. */
export function createExternalMcpCodeIntelligenceCaller(
  projectRoot: string,
  serverId: string,
  workflowId?: string,
): CodeIntelligenceToolCaller {
  return {
    async call<T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> {
      const outcome = await callExternalTool(projectRoot, {
        serverId,
        tool,
        args,
        ...(workflowId ? { workflowId } : {}),
      });
      if (outcome.status !== 'success' || !outcome.value) {
        const reason = outcome.reason ?? outcome.status;
        throw new Error(`External code-intelligence tool ${tool} failed: ${reason}`);
      }
      const rawText = outcome.value.content.map((block) => block.text).join('\n');
      return JSON.parse(rawText) as T;
    },
  };
}

/** The provider for a configured project, beside the failure policy its profile declares. */
export interface CreatedCodeIntelligence {
  readonly provider: RailsFlowExplorerProvider;
  /** From the profile: a failed collection degrades instead of throwing when true. */
  readonly failOpen: boolean;
}

/** Instantiate the configured CodeIntelligenceProvider for a project, or null if disabled. */
export function createCodeIntelligenceProvider(options: {
  readonly profile: ProjectProfile;
  readonly projectRoot: string;
  readonly expectedRevision?: string;
  readonly workflowId?: string;
}): CreatedCodeIntelligence | null {
  const cfg = options.profile.codeIntelligence;
  if (!cfg || cfg.provider !== 'rails-flow-explorer') {
    return null;
  }
  return {
    provider: new RailsFlowExplorerProvider({
      caller: createExternalMcpCodeIntelligenceCaller(
        options.projectRoot,
        cfg.serverId,
        options.workflowId,
      ),
      ...(options.expectedRevision !== undefined
        ? { expectedRevision: options.expectedRevision }
        : {}),
      requireFreshRevision: cfg.requireFreshRevision,
    }),
    // The failure policy travels with the provider, so a caller cannot reach the one
    // without also holding the other: a profile's failOpen can no longer be dropped.
    failOpen: cfg.failOpen,
  };
}
