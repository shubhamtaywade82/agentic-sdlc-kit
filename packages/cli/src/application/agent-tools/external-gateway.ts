// packages/cli/src/application/agent-tools/external-gateway.ts
//
// The assistant's gateway to the approved external MCP servers. It never widens authority: the
// effective registry (user registry narrowed by the project) decides which tools exist, and the
// broker decides every call. The gateway adds one rule of its own: capabilities reserved for the
// kit's lifecycle are refused here, so an assistant cannot invalidate the index on its own.

import type { AgentCapability } from '@agentic-sdlc-kit/contracts';
import {
  callExternalTool,
  loadEffectiveServerConfig,
  requiresApproval,
  type RegistryLocation,
} from '../external-mcp/index.js';

export interface GatewayContext {
  readonly projectRoot: string;
  readonly registry?: RegistryLocation;
}

type Result =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };

const LIFECYCLE_ONLY: ReadonlySet<AgentCapability> = new Set<AgentCapability>([
  'code_index.refresh',
]);

/** Server and tool names with their grants. No command, no environment value, no endpoint. */
export async function externalList(ctx: GatewayContext): Promise<Result> {
  const loaded = await loadEffectiveServerConfig(ctx.projectRoot, ctx.registry);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const servers = loaded.config.servers.map((server) => ({
    id: server.id,
    enabled: server.enabled,
    origin: loaded.origins[server.id],
    environmentNames: server.envAllowlist,
    tools: server.tools.map((grant) => ({
      name: grant.name,
      capability: grant.capability,
      approvalRequired: requiresApproval(grant.capability),
      reservedForLifecycle: LIFECYCLE_ONLY.has(grant.capability),
    })),
  }));
  return { ok: true, value: { servers } };
}

/** True when the effective registry grants this tool a capability the kit reserves for itself. */
async function isLifecycleOnly(
  ctx: GatewayContext,
  serverId: string,
  tool: string,
): Promise<boolean> {
  const loaded = await loadEffectiveServerConfig(ctx.projectRoot, ctx.registry);
  const grant = loaded.ok
    ? loaded.config.servers.find((s) => s.id === serverId)?.tools.find((t) => t.name === tool)
    : undefined;
  return grant !== undefined && LIFECYCLE_ONLY.has(grant.capability);
}

export async function externalCall(
  ctx: GatewayContext,
  input: { serverId: string; tool: string; args: Record<string, unknown>; workflowId?: string },
): Promise<Result> {
  if (await isLifecycleOnly(ctx, input.serverId, input.tool)) {
    return { ok: true, value: { status: 'refused', reason: 'reserved_for_kit_lifecycle' } };
  }
  const outcome = await callExternalTool(
    ctx.projectRoot,
    {
      serverId: input.serverId,
      tool: input.tool,
      args: input.args,
      ...(input.workflowId ? { workflowId: input.workflowId } : {}),
    },
    ctx.registry ? { registry: ctx.registry } : {},
  );
  return {
    ok: true,
    value: {
      status: outcome.status,
      reason: outcome.reason,
      executionId: outcome.executionId,
      recorded: outcome.recorded,
      content: outcome.value?.content.map((block) => block.text) ?? [],
    },
  };
}
