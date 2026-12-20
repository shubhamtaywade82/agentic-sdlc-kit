// scripts/ecosystem-observe/semver.ts
//
// Picks a repository's latest release from its tags.

// An optional package-name prefix is allowed (ci-agent tags releases ci-agent-vX.Y.Z).
const SEMVER_TAG = /^(?:[a-z0-9][a-z0-9-]*-)?v?(\d+)\.(\d+)\.(\d+)$/;

/** Highest X.Y.Z tag (optionally v- or name-prefixed). Pre-releases and other tags are ignored. */
export function latestSemverTag(tags: string[]): { tag: string; version: string } | null {
  let best: { tag: string; parts: number[] } | null = null;
  for (const tag of tags) {
    const m = SEMVER_TAG.exec(tag);
    if (!m) continue;
    const parts = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (best === null || compareParts(parts, best.parts) > 0) best = { tag, parts };
  }
  return best === null ? null : { tag: best.tag, version: best.parts.join('.') };
}

function compareParts(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}
