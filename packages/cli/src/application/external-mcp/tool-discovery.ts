// packages/cli/src/application/external-mcp/tool-discovery.ts
//
// Finds a granted tool among the tools the server offers, and checks the arguments against
// that tool's declared input schema before the call. The server's schema is its own claim.
// The grant decides whether the tool may run; discovery only confirms that the tool exists
// and that the arguments fit the shape it declares.

import type { Client, Tool } from '@modelcontextprotocol/client';

const MAX_PAGES = 20;

/** Lists every page of the server's tools. Each page is bounded by the server's timeout, not the SDK default. */
export async function listOfferedTools(client: Client, timeoutMs: number): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const listed = await client.listTools(cursor === undefined ? undefined : { cursor }, {
      timeout: timeoutMs,
    });
    tools.push(...listed.tools);
    if (listed.nextCursor === undefined) return tools;
    cursor = listed.nextCursor;
  }
  throw new Error(`tool listing exceeded ${MAX_PAGES} pages`);
}

interface DeclaredShape {
  required?: unknown;
  properties?: unknown;
  additionalProperties?: unknown;
}

/** True when the arguments miss a required key, or carry a key the schema forbids. */
export function argumentsDoNotFit(tool: Tool, args: Record<string, unknown>): boolean {
  const shape = tool.inputSchema as DeclaredShape;
  const required = Array.isArray(shape.required) ? shape.required : [];
  if (required.some((key) => typeof key === 'string' && !(key in args))) return true;
  if (shape.additionalProperties !== false) return false;
  const known =
    shape.properties !== null && typeof shape.properties === 'object'
      ? Object.keys(shape.properties)
      : [];
  return Object.keys(args).some((key) => !known.includes(key));
}
