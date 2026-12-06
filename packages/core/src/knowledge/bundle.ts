// packages/core/src/knowledge/bundle.ts
//
// The local knowledge bundle (ADR-0027, amended for issue #50). Writing: only graduated entries that pass
// the scan are included; any other is omitted and named by id. Reading: all or nothing. The digest covers
// every entry, and one entry that is not graduated or fails the scan refuses the whole bundle.
// Local only: nothing is transported, and the episode ids (local ledger references) are not shared.

import { createHash } from 'node:crypto';
import { readEngineeringMemory } from '../learning/engineering-store.js';
import { canonicalize } from '../workflows/journal.js';
import { isExportable, scanEntry } from './gate.js';
import {
  Errors,
  err,
  KNOWLEDGE_BUNDLE_SCHEMA_VERSION,
  KNOWLEDGE_NAMESPACE,
  KnowledgeBundleSchema,
  ok,
  type EngineeringMemoryEntry,
  type KnowledgeBundle,
  type Result,
} from '@agentic-sdlc-kit/contracts';

/** Canonical JSON of a value as it is stored: undefined keys are dropped, as JSON.stringify drops them. */
export function canonicalJson(value: unknown): string {
  return canonicalize(JSON.parse(JSON.stringify(value)));
}

export function bundleDigest(entries: readonly EngineeringMemoryEntry[]): string {
  return createHash('sha256').update(canonicalJson(entries)).digest('hex');
}

/** The shared form of an entry. Episode ids name local ledger records, so they never leave the repository. */
function shareable(entry: EngineeringMemoryEntry): EngineeringMemoryEntry {
  return { ...entry, source: { ...entry.source, episodeIds: [] } };
}

export interface BundleBuild {
  readonly bundle: KnowledgeBundle;
  readonly refused: { id: string; reason: string }[];
  readonly keptLocal: number;
  readonly scanned: number;
}

/** Pure given the entries: the bundle of every entry that may be shared, and the refusals. */
export function buildKnowledgeBundle(
  entries: readonly EngineeringMemoryEntry[],
  namespace: string,
  createdAt: Date,
): Result<BundleBuild> {
  if (!KNOWLEDGE_NAMESPACE.test(namespace)) {
    return err(Errors.contractInvalid('namespace must be a short kebab-case name', { namespace }));
  }
  const picked: EngineeringMemoryEntry[] = [];
  const refused: { id: string; reason: string }[] = [];
  let keptLocal = 0;
  for (const entry of entries) {
    if (!isExportable(entry)) {
      keptLocal += 1;
      continue;
    }
    const reason = scanEntry(entry);
    if (reason !== null) {
      refused.push({ id: entry.id, reason });
      continue;
    }
    picked.push(shareable(entry));
  }
  const sorted = picked.sort((a, b) => a.id.localeCompare(b.id));
  const parsed = KnowledgeBundleSchema.safeParse({
    schemaVersion: KNOWLEDGE_BUNDLE_SCHEMA_VERSION,
    namespace,
    createdAt: createdAt.toISOString(),
    digest: bundleDigest(sorted),
    entries: sorted,
  });
  if (!parsed.success) return err(Errors.contractInvalid('the bundle does not validate', { namespace }));
  const refusedSorted = refused.sort((a, b) => a.id.localeCompare(b.id));
  return ok({ bundle: parsed.data, refused: refusedSorted, keptLocal, scanned: entries.length });
}

/** Builds a bundle from this repository's engineering memory. Nothing is written. */
export async function knowledgeExportBundle(
  projectRoot: string,
  namespace: string,
  createdAt: Date,
): Promise<Result<BundleBuild>> {
  const memory = await readEngineeringMemory(projectRoot);
  if (!memory.ok) return memory;
  return buildKnowledgeBundle(memory.value, namespace, createdAt);
}

/**
 * Verifies a bundle read from a file: its shape, its digest, and every entry's gate. Any failure refuses
 * the whole bundle, and the message names the entry id and the reason, never the matched text.
 */
export function parseKnowledgeBundle(json: unknown): Result<KnowledgeBundle> {
  const parsed = KnowledgeBundleSchema.safeParse(json);
  if (!parsed.success) return err(Errors.contractInvalid('the file is not a valid knowledge bundle'));
  const bundle = parsed.data;
  if (bundleDigest(bundle.entries) !== bundle.digest) {
    return err(Errors.contractInvalid('the bundle digest does not match its entries: the file was edited or truncated'));
  }
  const ids = new Set<string>();
  for (const entry of bundle.entries) {
    if (ids.has(entry.id)) return err(Errors.contractInvalid(`the bundle repeats the entry id ${entry.id}`));
    ids.add(entry.id);
    if (!isExportable(entry)) return err(Errors.contractInvalid(`entry ${entry.id} has no graduated bench delta`));
    const reason = scanEntry(entry);
    if (reason !== null) return err(Errors.contractInvalid(`entry ${entry.id} refused: ${reason}`));
  }
  return ok(bundle);
}
