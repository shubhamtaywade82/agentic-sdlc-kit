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
import { callExternalTool, type RegistryLocation } from '../external-mcp/index.js';
import { RFE_SERVER } from '../external-mcp/catalog.js';

/** The read-only rfe_* tools the kit grants: every RFE tool whose capability is repository.read. */
export const RFE_READ_ONLY_TOOLS: readonly string[] = RFE_SERVER.tools
  .filter((t) => t.capability === 'repository.read')
  .map((t) => t.name);

/** The ExternalMcpServer entry for RFE, taken from the catalog so the preset and `kit mcp install` agree. */
export function defaultRfeMcpServerConfig(options?: {
  readonly serverId?: string;
  readonly command?: string;
  readonly args?: readonly string[];
}): ExternalMcpServer {
  return ExternalMcpServerSchema.parse({
    ...RFE_SERVER,
    id: options?.serverId ?? RFE_SERVER.id,
    command: options?.command ?? RFE_SERVER.command,
    args: [...(options?.args ?? RFE_SERVER.args)],
  });
}

/**
 * The provider answered and refused this call (for example, a secret file). That is an answer, not
 * an outage, so it is reported as such. The provider's own message is not kept: tool output is
 * untrusted, and the broker never records it.
 */
export class ProviderRefusedError extends Error {
  readonly tool: string;

  constructor(tool: string) {
    super(`External code-intelligence tool ${tool} refused the call`);
    this.name = 'ProviderRefusedError';
    this.tool = tool;
  }
}

/** Wrap the ADR-0029 external MCP broker as a typed JSON CodeIntelligenceToolCaller. */
export function createExternalMcpCodeIntelligenceCaller(
  projectRoot: string,
  serverId: string,
  workflowId?: string,
  registry?: RegistryLocation,
): CodeIntelligenceToolCaller {
  return {
    async call<T = unknown>(tool: string, args: Record<string, unknown>): Promise<T> {
      const outcome = await callExternalTool(
        projectRoot,
        { serverId, tool, args, ...(workflowId ? { workflowId } : {}) },
        registry ? { registry } : {},
      );
      if (outcome.status !== 'success' || !outcome.value) {
        const reason = outcome.reason ?? outcome.status;
        if (outcome.reason === 'tool_error') throw new ProviderRefusedError(tool);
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
  readonly registry?: RegistryLocation;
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
        options.registry,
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
