// packages/cli/src/application/agent-tools/ecosystem-tools.ts
//
// The read-only ecosystem tool for agent hosts. It takes no argument, writes nothing, and starts no process.

import { KitEcosystemStatusInputSchema } from '@agentic-sdlc-kit/contracts';
import { ecosystemSnapshot } from '../ecosystem/snapshot.js';
import type { AgentToolResult } from './dispatch.js';

export const ECOSYSTEM_TOOL_DEFINITIONS = [
  {
    name: 'kit_ecosystem_status',
    description:
      'Report how this kit is linked to memory, the user MCP registry and the Claude mod (ecosystem-status/1). Read-only: it starts no server and takes no argument.',
    inputSchema: KitEcosystemStatusInputSchema,
  },
] as const;

export async function callEcosystemTool(
  name: string,
  input: unknown,
  projectRoot: string,
): Promise<AgentToolResult> {
  if (name !== 'kit_ecosystem_status') return { ok: false, error: `unknown ecosystem tool: ${name}` };
  const parsed = KitEcosystemStatusInputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return { ok: false, error: `invalid input for kit_ecosystem_status: ${parsed.error.message}` };
  }
  return { ok: true, value: await ecosystemSnapshot(projectRoot) };
}
