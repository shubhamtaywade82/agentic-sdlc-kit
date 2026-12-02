// scripts/sdk-boundary.ts
//
// The MCP SDK import boundary (ADR-0029). Only the external-mcp application layer and the kit's
// own MCP server may import @modelcontextprotocol/*. Core, contracts and the rest of the CLI reach
// external tools through the broker, never through the SDK.
//
// Pure functions over repo-relative paths and source text, so the rule is tested with fixtures
// (scripts/sdk-boundary.test.ts) and the tree is checked by check-architecture.ts.

const SDK_PREFIX = '@modelcontextprotocol/';

/** Production code and tests under this directory may import the SDK. */
const SDK_HOME_DIR = 'packages/cli/src/application/external-mcp/';

/** Files outside that directory that may import the SDK: the kit's MCP server and its test. */
const SDK_HOME_FILES: ReadonlyArray<string> = [
  'packages/cli/src/application/agent-tools/mcp-server.ts',
  'packages/cli/src/application/agent-tools/mcp-server.test.ts',
];

// Static import, re-export and dynamic import() with a literal specifier. A computed specifier is
// not matched, the same limit check-architecture.ts has for sibling imports.
const SPECIFIER = /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']/g;

const MODULE_FILE = /\.[cm]?[jt]sx?$/;

/**
 * Whether a file name is one the boundary scans. A .js or .mjs module imports the SDK just as a
 * .ts file does, so the scan does not stop at TypeScript.
 */
export function isSdkScannedFile(name: string): boolean {
  return MODULE_FILE.test(name);
}

function sdkImportAllowed(relPath: string): boolean {
  // The trailing slash matters: a sibling directory that shares the prefix is not the boundary.
  return relPath.startsWith(SDK_HOME_DIR) || SDK_HOME_FILES.includes(relPath);
}

/**
 * The SDK specifiers that a file imports from outside the boundary. `relPath` is repo-relative
 * with '/' separators. An empty array means the file is clean.
 */
export function sdkImportViolations(relPath: string, source: string): string[] {
  if (sdkImportAllowed(relPath)) return [];
  const flagged: string[] = [];
  for (const match of source.matchAll(SPECIFIER)) {
    const specifier = match[1];
    if (specifier !== undefined && specifier.startsWith(SDK_PREFIX)) flagged.push(specifier);
  }
  return flagged;
}
