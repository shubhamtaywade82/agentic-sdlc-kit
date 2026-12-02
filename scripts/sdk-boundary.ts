// scripts/sdk-boundary.ts
//
// The MCP SDK import boundary (ADR-0029). Only the external-mcp application layer and the kit's
// own MCP server may import @modelcontextprotocol/*. Core, contracts and the rest of the CLI reach
// external tools through the broker, never through the SDK.
//
// A static scanner sees only what the source spells out, so the rule also refuses the forms that
// would hide an import from it. Outside the boundary, a dynamic import() or require() whose
// specifier is not a quoted string is a violation, even when it does not name the SDK, because the
// scanner cannot tell what it loads. So is importing the module builtin, whose loader can load
// anything. Inside the boundary these forms are allowed, since the SDK may be imported there.
//
// Pure functions over repo-relative paths and source text, so the rule is tested with fixtures
// (scripts/sdk-boundary.test.ts) and the tree is checked by check-architecture.ts.

export interface BoundaryFinding {
  readonly specifier: string;
  readonly reason: string;
}

const SDK_PREFIX = '@modelcontextprotocol/';

/** Production code and tests under this directory may import the SDK. */
const SDK_HOME_DIR = 'packages/cli/src/application/external-mcp/';

/** Files outside that directory that may import the SDK: the kit's MCP server and its test. */
const SDK_HOME_FILES: ReadonlyArray<string> = [
  'packages/cli/src/application/agent-tools/mcp-server.ts',
  'packages/cli/src/application/agent-tools/mcp-server.test.ts',
];

/** Builtins that load arbitrary modules, so a module that imports them can reach the SDK unseen. */
const LOADER_BUILTINS: ReadonlySet<string> = new Set(['node:module', 'module']);

// A quoted specifier after a static import or export-from, after import(), or after require().
// Group 1 is the import and export form, group 2 the require form.
const LITERAL =
  /(?:import|export)(?:\s+[^;]*?\s+from|\s*\(\s*)\s*["']([^"']+)["']|\brequire\s*\(\s*["']([^"']+)["']/g;

// A dynamic import() or require() whose first argument is not a quoted string: a template literal,
// an identifier, or a call. An empty pair of parentheses is not matched. It appears in prose, and it
// loads nothing.
const COMPUTED = /\b(?:import|require)\s*\(\s*(?!["'\s)])/g;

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

const SDK_REASON = 'imports the MCP SDK outside the external-mcp layer (ADR-0029)';
const LOADER_REASON = 'imports a module loader, which can load the SDK past the scanner (ADR-0029)';
const COMPUTED_REASON =
  'dynamic import or require with a computed specifier cannot be checked; use a quoted specifier (ADR-0029)';

function literalFindings(source: string): BoundaryFinding[] {
  const found: BoundaryFinding[] = [];
  for (const match of source.matchAll(LITERAL)) {
    const specifier = match[1] ?? match[2];
    if (specifier === undefined) continue;
    if (specifier.startsWith(SDK_PREFIX)) found.push({ specifier, reason: SDK_REASON });
    else if (LOADER_BUILTINS.has(specifier)) found.push({ specifier, reason: LOADER_REASON });
  }
  return found;
}

function computedFindings(source: string): BoundaryFinding[] {
  return [...source.matchAll(COMPUTED)].map((match) => ({
    specifier: `${match[0].startsWith('import') ? 'import' : 'require'}(<computed>)`,
    reason: COMPUTED_REASON,
  }));
}

/**
 * What a file imports from outside the boundary, or reaches in a form the scanner cannot read.
 * `relPath` is repo-relative with '/' separators. An empty array means the file is clean.
 */
export function sdkImportViolations(relPath: string, source: string): BoundaryFinding[] {
  if (sdkImportAllowed(relPath)) return [];
  return [...literalFindings(source), ...computedFindings(source)];
}
