// packages/cli/src/application/agent-tools/work-tools.ts
//
// kit_work_route (ADR-0052): the route for a request, for agent hosts.
// Advice only: the result authorizes nothing and starts nothing.

import { KitWorkRouteInputSchema } from '@agentic-sdlc-kit/contracts';
import { routeRequest } from '../work/route-request.js';
import type { AgentToolResult } from './dispatch.js';

export const WORK_TOOL_DEFINITIONS = [
  {
    name: 'kit_work_route',
    description:
      'Classify an engineering request (explore, explain, research, spike, poc, design, feature, extend, fix, debug, refactor, optimize, upgrade, docs, review, ci-fix, release, incident, ...) and return the WorkRoute: work kinds with evidence, verification profile, maturity, risk ceiling, recipe steps, the skills and Kit tools that apply, and what is unavailable. Read-only advice; it authorizes nothing.',
    inputSchema: KitWorkRouteInputSchema,
  },
] as const;

export async function callWorkTool(
  name: string,
  input: unknown,
  projectRoot: string,
): Promise<AgentToolResult> {
  if (name !== 'kit_work_route') return { ok: false, error: `unknown work tool: ${name}` };
  const parsed = KitWorkRouteInputSchema.safeParse(input ?? {});
  if (!parsed.success)
    return { ok: false, error: `invalid input for kit_work_route: ${parsed.error.message}` };
  return { ok: true, value: await routeRequest(parsed.data, projectRoot) };
}
