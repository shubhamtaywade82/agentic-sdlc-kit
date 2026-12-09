// scripts/tech-neutrality.ts
//
// Technology-neutrality ratchet for the stack-pack migration (ADR-0023 §4, applied to technology
// references). The generic core and the generic CLI must not name a technology: that knowledge
// belongs in packs. Today it is spread across both, and the migration moves it out file by file.
// This module counts technology tokens per file in packages/core/src and packages/cli/src and
// compares the counts with a committed baseline:
//   - a count above its baseline is new coupling and fails the build;
//   - a count below its baseline is stale and also fails, so the baseline is lowered in the same
//     commit that removes the reference. The baseline only moves down through review.
//
// Matching is whole-token and case-insensitive, with letters and digits excluded on both sides, so
// `perfect` does not match `rfe` while `RFE_SERVER` and `rails-flow-explorer` do. Comments count:
// prose that names a technology in generic code is the same coupling, and it moves with the code.
//
// Pure functions over repo-relative paths and source text, so the rule is tested with fixtures
// (scripts/tech-neutrality.test.ts) and the tree is checked by scripts/check-tech-neutrality.ts.

export const TECHNOLOGY_TOKENS: ReadonlyArray<string> = [
  'rails',
  'ruby',
  'rspec',
  'minitest',
  'rfe',
  'sidekiq',
  'pytest',
  'python',
  'rust',
  'nextjs',
  'node-typescript',
  'react-typescript',
  'pnpm',
];

export interface SourceText {
  readonly path: string;
  readonly text: string;
}

export interface Reference {
  readonly token: string;
  readonly line: number;
}

/** file -> token -> occurrence count. Only non-zero entries are present. */
export type Counts = Readonly<Record<string, Readonly<Record<string, number>>>>;

export interface Drift {
  readonly file: string;
  readonly token: string;
  readonly current: number;
  readonly allowed: number;
}

export interface Comparison {
  readonly increased: ReadonlyArray<Drift>;
  readonly stale: ReadonlyArray<Drift>;
}

const GUARDED_ROOTS: ReadonlyArray<string> = ['packages/core/src/', 'packages/cli/src/'];

export function isGuardedSource(relPath: string): boolean {
  if (!GUARDED_ROOTS.some((root) => relPath.startsWith(root))) return false;
  if (!relPath.endsWith('.ts')) return false;
  return !relPath.endsWith('.test.ts') && !relPath.endsWith('.d.ts');
}

const PATTERNS: ReadonlyArray<{ token: string; pattern: RegExp }> = TECHNOLOGY_TOKENS.map(
  (token) => ({ token, pattern: new RegExp(`(?<![a-z0-9])${token}(?![a-z0-9])`, 'gi') }),
);

export function referencesIn(text: string): Reference[] {
  const found: Reference[] = [];
  text.split('\n').forEach((lineText, index) => {
    for (const { token, pattern } of PATTERNS) {
      const occurrences = [...lineText.matchAll(pattern)].length;
      for (let i = 0; i < occurrences; i += 1) found.push({ token, line: index + 1 });
    }
  });
  return found;
}

export function referenceMap(files: ReadonlyArray<SourceText>): Map<string, Reference[]> {
  const map = new Map<string, Reference[]>();
  for (const file of files) {
    const refs = referencesIn(file.text);
    if (refs.length > 0) map.set(file.path, refs);
  }
  return map;
}

export function countsFrom(refs: ReadonlyMap<string, ReadonlyArray<Reference>>): Counts {
  const counts: Record<string, Record<string, number>> = {};
  for (const [file, list] of refs) {
    const tally: Record<string, number> = {};
    for (const ref of list) tally[ref.token] = (tally[ref.token] ?? 0) + 1;
    counts[file] = tally;
  }
  return counts;
}

export function totalOf(counts: Counts): number {
  let total = 0;
  for (const tokens of Object.values(counts)) {
    for (const n of Object.values(tokens)) total += n;
  }
  return total;
}

export function compareToBaseline(current: Counts, baseline: Counts): Comparison {
  const increased: Drift[] = [];
  const stale: Drift[] = [];
  const files = new Set([...Object.keys(current), ...Object.keys(baseline)]);
  for (const file of [...files].sort()) {
    const cur = current[file] ?? {};
    const base = baseline[file] ?? {};
    const tokens = new Set([...Object.keys(cur), ...Object.keys(base)]);
    for (const token of [...tokens].sort()) {
      const drift = { file, token, current: cur[token] ?? 0, allowed: base[token] ?? 0 };
      if (drift.current > drift.allowed) increased.push(drift);
      else if (drift.current < drift.allowed) stale.push(drift);
    }
  }
  return { increased, stale };
}

export function serializeBaseline(counts: Counts): string {
  const sorted: Record<string, Record<string, number>> = {};
  for (const file of Object.keys(counts).sort()) {
    const tokens = counts[file] ?? {};
    sorted[file] = Object.fromEntries(
      Object.keys(tokens)
        .sort()
        .map((t) => [t, tokens[t] ?? 0]),
    );
  }
  return `${JSON.stringify({ schemaVersion: 1, counts: sorted }, null, 2)}\n`;
}

/** Rejects anything but the exact shape the writer produces, so a hand-edit cannot loosen the gate. */
export function parseBaseline(raw: string): Counts {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed) || parsed['schemaVersion'] !== 1 || !isRecord(parsed['counts'])) {
    throw new Error('baseline must be { schemaVersion: 1, counts: { file: { token: count } } }');
  }
  const counts: Record<string, Record<string, number>> = {};
  for (const [file, tokens] of Object.entries(parsed['counts'])) {
    if (!isRecord(tokens)) throw new Error(`baseline entry for ${file} must be an object`);
    counts[file] = {};
    for (const [token, n] of Object.entries(tokens)) {
      if (!Number.isInteger(n) || (n as number) < 1) {
        throw new Error(`baseline count for ${file}:${token} must be a positive integer`);
      }
      counts[file][token] = n as number;
    }
  }
  return counts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
