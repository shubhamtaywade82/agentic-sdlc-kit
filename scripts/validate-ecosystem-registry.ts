// scripts/validate-ecosystem-registry.ts
//
// Validates ecosystem/registry.json against the ecosystem registry contract
// (ADR-ECO-005). The same rules are expressed as a JSON Schema in
// ecosystem/registry.schema.json for external tooling; this validator keeps
// the repo free of a JSON-Schema runtime by hand-rolling the structure checks
// plus semantic checks the schema cannot express:
//
//   1. names and repository slugs are unique
//   2. consumers, dependencies and releaseAuthority reference registered names
//   3. every canonical role has exactly one canonical owner
//   4. audited repositories carry at least one evidence link
//   5. adjacent repositories never claim a verified integration
//   6. inventoryEvidence states its coverage and confidence honestly
//   7. (REG-016) ecosystem/observed.json covers every record, hand-written counts
//      match it, evidence is no older than maxStalenessDays on today's date, and
//      sourceCommit is not a commit that edits registry.json (needs full history)
//
// Run: tsx scripts/validate-ecosystem-registry.ts
// Exit codes: 0 valid, 1 invalid (errors printed to stderr).
//
// Rule modules live in scripts/validate-ecosystem-registry/. This file keeps the
// public surface and the CLI entry: loadRegistry resolves ecosystem/registry.json
// relative to this file's own location, so it must not move.

import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isSelfReferentialCommit } from './validate-ecosystem-registry/evidence.js';
import type {
  EcosystemRegistry,
  RepositoryRecord,
  ValidationResult,
} from './validate-ecosystem-registry/types.js';
import { validateRegistry } from './validate-ecosystem-registry/validate.js';

export type { EcosystemRegistry, RepositoryRecord, ValidationResult };
export { isSelfReferentialCommit, validateRegistry };

/** Loads and parses the registry from disk. */
export async function loadRegistry(rel = 'ecosystem/registry.json'): Promise<EcosystemRegistry> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const raw = await readFile(path.join(root, rel), 'utf8');
  return JSON.parse(raw) as EcosystemRegistry;
}

function git(args: string[]): { ok: boolean; out: string } {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout || '').trim() };
}

/**
 * Every commit that edits ecosystem/registry.json, or null when history is shallow or
 * unreadable: the provenance rule cannot be checked then, and the CLI fails closed.
 */
export function registryEditCommits(): string[] | null {
  const shallow = git(['rev-parse', '--is-shallow-repository']);
  if (!shallow.ok || shallow.out !== 'false') return null;
  const log = git(['log', '--format=%H', '--', 'ecosystem/registry.json']);
  return log.ok ? log.out.split('\n').filter((l) => /^[0-9a-f]{40}$/.test(l)) : null;
}

/** CLI entry: every rule, including run-date staleness and sourceCommit provenance. */
export async function main(): Promise<number> {
  let registry: unknown;
  let observed: unknown;
  try {
    registry = await loadRegistry();
    observed = JSON.parse(
      await readFile(
        path.join(
          path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
          'ecosystem/observed.json',
        ),
        'utf8',
      ),
    );
  } catch (err) {
    console.error(
      `::error::cannot read ecosystem/registry.json or ecosystem/observed.json (${String(err)})`,
    );
    return 1;
  }
  const registryCommits = registryEditCommits();
  if (registryCommits === null) {
    console.error(
      '::error::registry:validate needs full git history to check sourceCommit (fetch-depth: 0)',
    );
    return 1;
  }
  const today = new Date().toISOString().slice(0, 10);
  const result = validateRegistry(registry, { observed, today, registryCommits });
  if (!result.ok) {
    for (const e of result.errors) console.error(`::error::${e}`);
    console.error(`ecosystem registry: ${result.errors.length} error(s)`);
    return 1;
  }
  const count = (registry as EcosystemRegistry).repositories.length;
  console.log(`ecosystem registry: valid (${count} repositories, evidence checked on ${today})`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code));
}
