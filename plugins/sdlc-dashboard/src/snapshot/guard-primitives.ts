// plugins/sdlc-dashboard/src/snapshot/guard-primitives.ts
//
// Shape checks shared by the snapshot guards. A check returns the path of the
// first field that breaks the contract, or null. Dependency-free by design.

export type Check = string | null;
export type Obj = Record<string, unknown>;

export const SECTION = ['ok', 'partial', 'unavailable'];
export const PHASES = ['red', 'green', 'refactor', 'baseline'];
export const TASK_PHASES = ['red', 'green', 'refactor', 'baseline', 'completed'];
export const TASK_STATES = ['pending', 'running', 'blocked', 'failed', 'verified', 'unknown'];
export const FRESHNESS = ['fresh', 'stale', 'unbound', 'unavailable'];
export const GATES = ['satisfied', 'rejected'];
export const ACTORS = ['agent', 'human', 'kit'];
export const SEVERITIES = ['P0', 'P1', 'P2', 'P3', 'Nit'];

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isStr = (v: unknown): v is string => typeof v === 'string';
export const isNonNegInt = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
export const isStrArray = (v: unknown): boolean => Array.isArray(v) && v.every(isStr);
// Mirrors z.array(z.string().min(1)).min(1): an empty element is refused, not only an empty list.
export const isNonEmptyStrArray = (v: unknown): boolean =>
  Array.isArray(v) && v.length > 0 && v.every((s: unknown) => isStr(s) && s.length > 0);
export const oneOf = (v: unknown, options: readonly string[]): boolean => isStr(v) && options.includes(v);
export const optional = (o: Obj, key: string, ok: (v: unknown) => boolean): boolean => o[key] === undefined || ok(o[key]);
export const nullable = (ok: (v: unknown) => boolean) => (v: unknown): boolean => v === null || ok(v);

export function at(path: string, valid: boolean): Check {
  return valid ? null : path;
}

/** Checks each element of a bounded list; the first violation names its index. */
export function eachItem(path: string, value: unknown, max: number, check: (v: unknown, p: string) => Check): Check {
  if (!Array.isArray(value)) return path;
  if (value.length > max) return `${path}.length`;
  for (let i = 0; i < value.length; i++) {
    const bad = check(value[i], `${path}[${i}]`);
    if (bad !== null) return bad;
  }
  return null;
}
