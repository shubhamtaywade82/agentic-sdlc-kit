import { stripComments } from './comments.js';
import { LOADER_BUILTINS, SDK_PREFIX, sdkImportAllowed } from './policy.js';

export interface BoundaryFinding {
  readonly specifier: string;
  readonly reason: string;
}

// A static import or export-from with a quoted specifier, and the bare side-effect import, which
// names its module with no from and no clause. Whitespace is optional where JavaScript makes it
// optional (`import{Client}from'pkg'` is valid source), so the keyword ends at a word boundary
// rather than a space, and `from` is bounded the same way: prose such as "importantly from" or
// "re-exported from" still never matches, because a keyword that continues into a longer word is
// not the keyword. Group 1 holds the from-form's specifier, group 2 the bare form's.
const STATIC =
  /\b(?:import|export)(?!\w)[^;]*?\s*\bfrom\s*["']([^"']+)["']|\bimport(?!\w)\s*["']([^"']+)["']/g;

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
  // Comments load nothing, so they are stripped first: prose there may name any import form.
  const code = stripComments(source);
  return [...staticFindings(code), ...parenFindings(code)]
    .sort((a, b) => a.at - b.at)
    .map((located) => located.finding);
}
