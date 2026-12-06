// packages/cli/src/application/external-mcp/tool-discovery.ts
//
// Finds a granted tool among the tools the server offers, and checks the arguments against
// that tool's declared input schema before the call. The server's schema is its own claim.
// The grant decides whether the tool may run; discovery only confirms that the tool exists
// and that the arguments fit the shape it declares.
//
// A listing page is untrusted input. A page that does not hold the protocol's shape — a
// `tools` that is not an array, an entry with no string name or no object schema, a cursor
// that is not a non-empty string, or a listing that pages forever or totals more than
// MAX_LISTED_TOOLS entries or MAX_LISTING_BYTES bytes — raises ListingInvalidError, which the
// broker records as `listing_invalid` rather than reading as no tools offered. The caps bound
// the only accumulation of untrusted data in the layer. An entry count alone does not bound
// memory: an entry's name and schema are unbounded, so the byte total is what holds.

import type { Client, Tool } from '@modelcontextprotocol/client';

const MAX_PAGES = 20;

/** No server the kit grants tools on offers more than a handful; 1000 entries sits far above
 * any sane registry while capping a hostile server's count. */
const MAX_LISTED_TOOLS = 1000;

/** Bounds the UTF-8 bytes of every entry retained across pages, not just their count. */
const MAX_LISTING_BYTES = 1_048_576;

/** Raised when a listing page does not hold the shape the protocol promises. */
export class ListingInvalidError extends Error {
  constructor(detail: string) {
    super(`tool listing is malformed: ${detail}`);
    this.name = 'ListingInvalidError';
  }
}

/** A tool entry the kit can read: an object with a non-empty string name and an object schema. */
function isToolEntry(entry: unknown): boolean {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const { name, inputSchema } = entry as { name?: unknown; inputSchema?: unknown };
  if (typeof name !== 'string' || name.length === 0) return false;
  if (inputSchema === null || inputSchema === undefined) return false;
  return typeof inputSchema === 'object' && !Array.isArray(inputSchema);
}

/** The page's protocol shape, checked before any of its entries is counted, measured or kept. */
function readPage(listed: unknown): { tools: unknown[]; nextCursor: unknown } {
  if (listed === null || typeof listed !== 'object') {
    throw new ListingInvalidError('a page is not an object');
  }
  const { tools, nextCursor } = listed as { tools?: unknown; nextCursor?: unknown };
  if (!Array.isArray(tools)) {
    throw new ListingInvalidError('page tools is not an array');
  }
  if (tools.some((entry) => !isToolEntry(entry))) {
    throw new ListingInvalidError('a tool entry has no string name or no object inputSchema');
  }
  if (nextCursor !== undefined && (typeof nextCursor !== 'string' || nextCursor === '')) {
    // An empty cursor is not a cursor: honouring it would page to the cap on a server that
    // answers '' forever, twenty round trips recorded as one malformed listing.
    throw new ListingInvalidError('nextCursor is not a non-empty string');
  }
  return { tools, nextCursor };
}

/** Lists every page of the server's tools. Each page is bounded by the server's timeout, not the SDK default. */
export async function listOfferedTools(client: Client, timeoutMs: number): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  let listedBytes = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const listed = await client.listTools(cursor === undefined ? undefined : { cursor }, {
      timeout: timeoutMs,
    });
    const { tools: pageTools, nextCursor } = readPage(listed);
    if (tools.length + pageTools.length > MAX_LISTED_TOOLS) {
      throw new ListingInvalidError(`exceeded ${MAX_LISTED_TOOLS} listed tools`);
    }
    // The page is already in memory once parsed; the bound is on what is retained across pages.
    listedBytes += Buffer.byteLength(JSON.stringify(pageTools), 'utf8');
    if (listedBytes > MAX_LISTING_BYTES) {
      throw new ListingInvalidError(`exceeded ${MAX_LISTING_BYTES} listed bytes`);
    }
    // Appended one by one: spreading an unbounded page into push would itself be the
    // accumulation the cap exists to prevent.
    for (const entry of pageTools as Tool[]) tools.push(entry);
    if (nextCursor === undefined) return tools;
    cursor = nextCursor as string;
  }
  throw new ListingInvalidError(`exceeded ${MAX_PAGES} pages`);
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
