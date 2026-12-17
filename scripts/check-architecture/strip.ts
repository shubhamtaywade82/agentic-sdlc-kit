// scripts/check-architecture/strip.ts
// Comment stripping for import matching.

type Quote = '"' | "'" | '`';

interface StripState {
  /** True while a block comment opened on an earlier line is still open. */
  inBlock: boolean;
}

function isQuote(ch: string): ch is Quote {
  return ch === '"' || ch === "'" || ch === '`';
}

/**
 * Remove line comments and block comments without touching string
 * literals (a URL or a TODO quoting an import is not code). Conservative,
 * line-oriented: good enough for gating imports, not a JS parser.
 */
export function stripComments(source: string): string {
  const state: StripState = { inBlock: false };
  return source
    .split('\n')
    .map((line) => stripLine(line, state))
    .join('\n');
}

function stripLine(line: string, state: StripState): string {
  let kept = '';
  let quote: Quote | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '';
    if (quote !== null) {
      kept += ch;
      if (ch === quote && line[i - 1] !== '\\') quote = null;
    } else if (state.inBlock) {
      if (ch === '*' && line[i + 1] === '/') {
        state.inBlock = false;
        i++; // consume the '/'
      }
    } else if (ch === '/' && line[i + 1] === '/') {
      break; // rest of line is a comment
    } else if (ch === '/' && line[i + 1] === '*') {
      state.inBlock = true;
      i++; // consume the '*'
    } else {
      if (isQuote(ch)) quote = ch;
      kept += ch;
    }
  }
  return kept;
}
