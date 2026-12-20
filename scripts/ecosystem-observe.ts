// scripts/ecosystem-observe.ts
//
// REG-016: generates ecosystem/observed.json, the per-repository evidence that the
// hand-written registry (ecosystem/registry.json) is checked against. For every
// registered repository it records the default branch and its HEAD SHA, the latest
// release tag and version, the npm version of each listed public package, and
// repository-specific counts (today: agentic-mods mod counts). Same inputs give the
// same file: repositories and packages are sorted, keys are written in a fixed order.
//
// The registry's own repository is recorded at inventoryEvidence.sourceCommit, not at
// its moving HEAD: committing this file moves that HEAD, so a live value could never
// match. The validator then requires sourceCommit to be a real, non-registry commit.
//
// Reads use public endpoints only: `git ls-remote` for heads and tags,
// raw.githubusercontent.com for files at a pinned SHA, and the npm registry's
// dist-tags endpoint. Nothing here writes anywhere except --write to observed.json.
//
// The pieces live under ./ecosystem-observe/. This file keeps the CLI and the barrel.
//
// Run:
//   tsx scripts/ecosystem-observe.ts --check   regenerate and diff; exit 1 on drift (default)
//   tsx scripts/ecosystem-observe.ts --write   regenerate and write ecosystem/observed.json

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OBSERVED_PATH, REGISTRY_HOST } from './ecosystem-observe/constants.js';
import { diffObservations } from './ecosystem-observe/diff.js';
import { liveSource } from './ecosystem-observe/live-source.js';
import { observe } from './ecosystem-observe/observe.js';
import { serializeObserved } from './ecosystem-observe/serialize.js';
import type { ObservedRegistry } from './ecosystem-observe/types.js';

export { GENERATED_BY, OBSERVED_PATH } from './ecosystem-observe/constants.js';
export { modsFacts } from './ecosystem-observe/facts.js';
export { liveSource } from './ecosystem-observe/live-source.js';
export { observe } from './ecosystem-observe/observe.js';
export { latestSemverTag } from './ecosystem-observe/semver.js';
export { diffObservations } from './ecosystem-observe/diff.js';
export { serializeObserved } from './ecosystem-observe/serialize.js';
export type {
  ObservationSource,
  ObservedRegistry,
  RepoObservation,
} from './ecosystem-observe/types.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Reads the committed evidence file. */
export async function loadObserved(rel = OBSERVED_PATH): Promise<ObservedRegistry> {
  return JSON.parse(await readFile(path.join(ROOT, rel), 'utf8')) as ObservedRegistry;
}

async function writeEvidence(fresh: ObservedRegistry, observedOn: string): Promise<number> {
  await writeFile(path.join(ROOT, OBSERVED_PATH), serializeObserved(fresh));
  console.log(
    `wrote ${OBSERVED_PATH} (${fresh.repositories.length} repositories, ${observedOn})`,
  );
  return 0;
}

async function checkEvidence(fresh: ObservedRegistry): Promise<number> {
  const drift = diffObservations(await loadObserved(), fresh);
  for (const d of drift) console.error(`::error::evidence drift: ${d}`);
  if (drift.length > 0) {
    console.error(
      `ecosystem evidence: ${drift.length} field(s) differ from a fresh scan; run --write and review`,
    );
    return 1;
  }
  console.log('ecosystem evidence: matches a fresh scan');
  return 0;
}

/** CLI entry. Returns the exit code. */
export async function main(argv: string[]): Promise<number> {
  const mode = argv.includes('--write') ? 'write' : 'check';
  const registryText = await readFile(path.join(ROOT, 'ecosystem/registry.json'), 'utf8');
  const observedOn = new Date().toISOString().slice(0, 10);
  let fresh: ObservedRegistry;
  try {
    fresh = await observe(JSON.parse(registryText), liveSource(), {
      observedOn,
      selfRepository: REGISTRY_HOST,
    });
  } catch (err) {
    console.error(`::error::ecosystem observe: ${(err as Error).message}`);
    return 1;
  }
  return mode === 'write' ? writeEvidence(fresh, observedOn) : checkEvidence(fresh);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
