// scripts/ecosystem-observe/serialize.ts
//
// The committed text form of the evidence file: a fixed key order, so a regeneration is a diff only
// when a fact changed.

import type { ObservedRegistry } from './types.js';

function sortedFacts(facts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(facts).sort(([a], [b]) => a.localeCompare(b)));
}

/** Stable text form: fixed key order, two-space indent, one trailing newline. */
export function serializeObserved(o: ObservedRegistry): string {
  const ordered = {
    generatedBy: o.generatedBy,
    observedOn: o.observedOn,
    repositories: o.repositories.map((r) => ({
      name: r.name,
      repository: r.repository,
      defaultBranch: r.defaultBranch,
      headSha: r.headSha,
      latestRelease:
        r.latestRelease === null
          ? null
          : { tag: r.latestRelease.tag, version: r.latestRelease.version },
      npm: r.npm.map((p) => ({ name: p.name, version: p.version })),
      ...(r.facts ? { facts: sortedFacts(r.facts) } : {}),
    })),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
