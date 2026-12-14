// scripts/validate-ecosystem-registry/references.ts
// Pass 2: consumers, dependencies and releaseAuthority must name registered repositories.

import { isString } from './primitives.js';
import type { Fail } from './types.js';

function isRegistered(names: ReadonlySet<string>, v: unknown): boolean {
  return isString(v) && names.has(v);
}

/** Runs after every record has been registered, so forward references resolve. */
export function checkReferences(entry: unknown, names: ReadonlySet<string>, fail: Fail): void {
  if (typeof entry !== 'object' || entry === null) return;
  const r = entry as Record<string, unknown>;
  const label = String(r.name);
  for (const c of Array.isArray(r.consumers) ? (r.consumers as unknown[]) : []) {
    if (!isRegistered(names, c)) fail(`${label}: consumer "${String(c)}" is not registered`);
  }
  const deps = Array.isArray(r.dependencies) ? (r.dependencies as Record<string, unknown>[]) : [];
  for (const d of deps) {
    if (!isRegistered(names, d?.name)) {
      fail(`${label}: dependency "${String(d?.name)}" is not registered`);
    }
  }
  if (r.releaseAuthority !== 'self' && !isRegistered(names, r.releaseAuthority)) {
    fail(`${label}: releaseAuthority "${String(r.releaseAuthority)}" is not registered`);
  }
}
