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
//
// Run: tsx scripts/validate-ecosystem-registry.ts
// Exit codes: 0 valid, 1 invalid (errors printed to stderr).
//
// Rule modules live in scripts/validate-ecosystem-registry/. This file keeps the
// public surface and the CLI entry: loadRegistry resolves ecosystem/registry.json
// relative to this file's own location, so it must not move.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  EcosystemRegistry,
  RepositoryRecord,
  ValidationResult,
} from './validate-ecosystem-registry/types.js';
import { validateRegistry } from './validate-ecosystem-registry/validate.js';

export type { EcosystemRegistry, RepositoryRecord, ValidationResult };
export { validateRegistry };

/** Loads and parses the registry from disk. */
export async function loadRegistry(
  rel = 'ecosystem/registry.json',
): Promise<EcosystemRegistry> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const raw = await readFile(path.join(root, rel), 'utf8');
  return JSON.parse(raw) as EcosystemRegistry;
}

/** CLI entry. */
export async function main(): Promise<number> {
  let registry: unknown;
  try {
    registry = await loadRegistry();
  } catch (err) {
    console.error(`::error::cannot read ecosystem/registry.json (${String(err)})`);
    return 1;
  }
  const result = validateRegistry(registry);
  if (!result.ok) {
    for (const e of result.errors) console.error(`::error::${e}`);
    console.error(`ecosystem registry: ${result.errors.length} error(s)`);
    return 1;
  }
  const count = (registry as EcosystemRegistry).repositories.length;
  console.log(`ecosystem registry: valid (${count} repositories)`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code));
}
