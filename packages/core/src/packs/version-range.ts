// packages/core/src/packs/version-range.ts
//
// Kit compatibility ranges for packs. The grammar is deliberately small: one or more
// space-separated comparators, each an operator (>=, >, <=, <, =) followed by a plain X.Y.Z version,
// for example ">=1.19.0 <2.0.0". Anything else is `invalid`. A pack whose range is invalid is refused,
// because a range the loader cannot read is not assumed to match.

export type RangeMatch = 'match' | 'mismatch' | 'invalid';

type Triple = readonly [number, number, number];

interface Comparator {
  readonly op: string;
  readonly version: Triple;
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const COMPARATOR = /^(>=|<=|>|<|=)(\d+\.\d+\.\d+)$/;

function parseVersion(text: string): Triple | undefined {
  const m = VERSION.exec(text);
  if (m === null) return undefined;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function parseComparator(token: string): Comparator | undefined {
  const m = COMPARATOR.exec(token);
  if (m === null) return undefined;
  const [, op, text] = m;
  const version = text === undefined ? undefined : parseVersion(text);
  return op === undefined || version === undefined ? undefined : { op, version };
}

function compareTriples(a: Triple, b: Triple): number {
  for (let i = 0; i < 3; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function holdsOp(cmp: number, op: string): boolean {
  switch (op) {
    case '>=':
      return cmp >= 0;
    case '>':
      return cmp > 0;
    case '<=':
      return cmp <= 0;
    case '<':
      return cmp < 0;
    default:
      return cmp === 0;
  }
}

export function matchesKitRange(version: string, range: string): RangeMatch {
  const v = parseVersion(version);
  const parsed = range.trim().split(/\s+/).map(parseComparator);
  const comparators = parsed.filter((c): c is Comparator => c !== undefined);
  if (v === undefined || comparators.length === 0 || comparators.length !== parsed.length) {
    return 'invalid';
  }
  return comparators.every((c) => holdsOp(compareTriples(v, c.version), c.op))
    ? 'match'
    : 'mismatch';
}
