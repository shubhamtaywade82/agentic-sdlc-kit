export const SDK_PREFIX = '@modelcontextprotocol/';

/** Production code and tests under this directory may import the SDK. */
const SDK_HOME_DIR = 'packages/cli/src/application/external-mcp/';

/** Files outside that directory that may import the SDK: the kit's MCP server and its test. */
const SDK_HOME_FILES: ReadonlyArray<string> = [
  'packages/cli/src/application/agent-tools/mcp-server.ts',
  'packages/cli/src/application/agent-tools/mcp-server.test.ts',
];

/** Builtins that load arbitrary modules, so a module that imports them can reach the SDK unseen. */
export const LOADER_BUILTINS: ReadonlySet<string> = new Set(['node:module', 'module']);

const MODULE_FILE = /\.[cm]?[jt]sx?$/;

/**
 * Whether a file name is one the boundary scans. A .js or .mjs module imports the SDK just as a
 * .ts file does, so the scan does not stop at TypeScript.
 */
export function isSdkScannedFile(name: string): boolean {
  return MODULE_FILE.test(name);
}

export function sdkImportAllowed(relPath: string): boolean {
  // The trailing slash matters: a sibling directory that shares the prefix is not the boundary.
  return relPath.startsWith(SDK_HOME_DIR) || SDK_HOME_FILES.includes(relPath);
}
