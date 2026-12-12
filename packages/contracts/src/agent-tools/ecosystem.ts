// packages/contracts/src/agent-tools/ecosystem.ts
//
// The read-only ecosystem tool. It reports the `ecosystem-status/1` snapshot, so a host can see how the kit is
// linked to memory, the user MCP registry and the Claude mod without starting any of them. It takes no input: a
// strict empty schema means no argument can widen what the tool reads.

import { z } from 'zod';

export const ECOSYSTEM_TOOL_NAMES = ['kit_ecosystem_status'] as const;
export type EcosystemToolName = (typeof ECOSYSTEM_TOOL_NAMES)[number];

export const KitEcosystemStatusInputSchema = z.object({}).strict();
export type KitEcosystemStatusInput = z.infer<typeof KitEcosystemStatusInputSchema>;
