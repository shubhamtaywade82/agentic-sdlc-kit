// packages/core/src/constitution/path-glob.ts
//
// Repository-relative path matching for rule scopes (ADR-0023).
//
// Supported syntax: `**/` (zero or more directories), `**` (anything,
// including separators), `*` (within one segment), `?` (one character).
// Deliberately no brace expansion, character classes or negation: every
// extra feature is a matcher bug waiting to happen in a rule-enforcement path.
//
// Node's path.matchesGlob is not used: it needs Node >=22.5 and the kit
// supports Node >=20.11.

const REGEXP_SPECIAL = /[.+^${}()|[\]\\]/g;

function escapeChar(ch: string): string {
  return ch.replace(REGEXP_SPECIAL, '\\$&');
}

/** Compiles a scope glob into an anchored RegExp. Pure. */
export function globToRegExp(pattern: string): RegExp {
  let out = '';
  let i = 0;
  while (i < pattern.length) {
    if (pattern.startsWith('**/', i)) {
      out += '(?:.*/)?';
      i += 3;
    } else if (pattern.startsWith('**', i)) {
      out += '.*';
      i += 2;
    } else {
      out += pattern[i] === '*' ? '[^/]*' : pattern[i] === '?' ? '[^/]' : escapeChar(pattern[i] ?? '');
      i += 1;
    }
  }
  return new RegExp(`^${out}$`);
}

/**
 * Normalizes a repository-relative path to forward slashes without a leading
 * `./`. Returns null for anything that is not a safe relative path: empty,
 * absolute (POSIX or drive-letter), or containing a `..` segment.
 */
export function normalizeRepoPath(input: string): string | null {
  const normalized = input.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  if (normalized === '' || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    return null;
  }
  if (normalized.split('/').some((segment) => segment === '..')) return null;
  return normalized;
}
