// scripts/sdk-boundary.ts
//
// The MCP SDK import boundary (ADR-0029). Only the external-mcp application layer and the kit's
// own MCP server may import @modelcontextprotocol/*. Core, contracts and the rest of the CLI reach
// external tools through the broker, never through the SDK.
//
// A static scanner sees only what the source spells out, so the rule also refuses the forms that
// would hide an import from it. Outside the boundary, a dynamic import() or require() is read as a
// literal specifier only when the whole first argument is one quoted string, ended by the call or
// followed by the options argument. Any other argument — a variable, a template literal, or a
// quoted string with a trailing expression, such as a specifier split across two strings — is a
// violation, even when it does not name the SDK, because the scanner cannot tell what it loads. So
// is importing the module builtin, whose loader can load anything. A bare side-effect import
// (`import '...'`) is read like any other literal form. Inside the boundary these forms are
// allowed, since the SDK may be imported there.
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

// A static import or export-from with a quoted specifier, and the bare side-effect import, which
// names its module with no from and no clause. Group 1 holds the from-form's specifier, group 2
// the bare form's. Zero whitespace is allowed between the keywords, so a minified or
// machine-written `import{X}from'...'` or `import {X}from'...'` is read like any other form.
const STATIC =
  /\b(?:import|export)\s*[^;]*?\s*from\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g;

// Every dynamic import() or require() call site. Each one is then classified: the argument list
// either begins with exactly one quoted string (a literal the scanner can read), is empty (prose;
// it loads nothing), or is something else (a form the scanner cannot read).
const OPENERS = /\b(?:import|require)\s*\(/g;

// An opener whose argument list begins with exactly one quoted string, ended by the call or
// followed by the options argument: import('x'), import('x', { ... }), require('x'). A quoted
// string with a trailing expression ('x' + suffix) does not match, so it stays unread.
const PAREN_LITERAL = /^(?:import|require)\s*\(\s*(["'])([^"']*)\1\s*[),]/;

// An opener with an empty argument list. It appears in prose, and it loads nothing.
const PAREN_EMPTY = /^(?:import|require)\s*\(\s*\)/;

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

/** A finding and where the scanner read it, so findings are reported in source order. */
interface LocatedFinding {
  readonly at: number;
  readonly finding: BoundaryFinding;
}

/** A literal specifier is a violation when it names the SDK or a module loader. */
function literalFinding(at: number, specifier: string): LocatedFinding | undefined {
  if (specifier.startsWith(SDK_PREFIX)) {
    return { at, finding: { specifier, reason: SDK_REASON } };
  }
  if (LOADER_BUILTINS.has(specifier)) {
    return { at, finding: { specifier, reason: LOADER_REASON } };
  }
  return undefined;
}

function staticFindings(source: string): LocatedFinding[] {
  const located: LocatedFinding[] = [];
  for (const match of source.matchAll(STATIC)) {
    const specifier = match[1] ?? match[2];
    if (specifier === undefined) continue;
    const found = literalFinding(match.index ?? 0, specifier);
    if (found !== undefined) located.push(found);
  }
  return located;
}

function parenFindings(source: string): LocatedFinding[] {
  const located: LocatedFinding[] = [];
  for (const opener of source.matchAll(OPENERS)) {
    const at = opener.index ?? 0;
    const call = source.slice(at);
    const literal = PAREN_LITERAL.exec(call);
    if (literal !== null) {
      const found = literalFinding(at, literal[2]);
      if (found !== undefined) located.push(found);
      continue;
    }
    if (PAREN_EMPTY.test(call)) continue;
    const word = opener[0].startsWith('import') ? 'import' : 'require';
    located.push({ at, finding: { specifier: `${word}(<computed>)`, reason: COMPUTED_REASON } });
  }
  return located;
}

/**
 * What a file imports from outside the boundary, or reaches in a form the scanner cannot read.
 * `relPath` is repo-relative with '/' separators. An empty array means the file is clean.
 */
export function sdkImportViolations(relPath: string, source: string): BoundaryFinding[] {
  if (sdkImportAllowed(relPath)) return [];
  return [...staticFindings(source), ...parenFindings(source)]
    .sort((a, b) => a.at - b.at)
    .map((located) => located.finding);
}
