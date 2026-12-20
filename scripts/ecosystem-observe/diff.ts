// scripts/ecosystem-observe/diff.ts
//
// Field-level differences between the committed evidence and a fresh scan.

import type { ObservedRegistry } from './types.js';

/** JSON text with object keys sorted at every level, so key order is never drift. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_key, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  );
}

function short(v: unknown): string {
  const s = typeof v === 'string' ? v : canonical(v);
  return /^[0-9a-f]{40}$/.test(s) ? s.slice(0, 10) : s;
}

const COMPARED_FIELDS = [
  'repository',
  'defaultBranch',
  'headSha',
  'latestRelease',
  'npm',
  'facts',
] as const;

/** Field-level differences between committed and fresh evidence. observedOn is ignored. */
export function diffObservations(committed: ObservedRegistry, fresh: ObservedRegistry): string[] {
  const out: string[] = [];
  const old = new Map(committed.repositories.map((r) => [r.name, r]));
  const now = new Map(fresh.repositories.map((r) => [r.name, r]));
  const names = [...new Set([...old.keys(), ...now.keys()])].sort();
  for (const name of names) {
    const a = old.get(name);
    const b = now.get(name);
    if (!a) {
      out.push(`${name}: not in the committed evidence`);
      continue;
    }
    if (!b) {
      out.push(`${name}: no longer registered`);
      continue;
    }
    for (const key of COMPARED_FIELDS) {
      const x = a[key] ?? null;
      const y = b[key] ?? null;
      if (canonical(x) !== canonical(y)) {
        out.push(`${name}.${key}: committed ${short(x)}, fresh ${short(y)}`);
      }
    }
  }
  return out;
}
