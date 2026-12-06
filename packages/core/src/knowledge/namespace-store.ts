// packages/core/src/knowledge/namespace-store.ts
//
// The namespace store (issue #50): entries imported from knowledge bundles, one file per namespace under
// the state directory. Imported entries are reference evidence from another repository. They never enter
// the local engineering memory, so they cannot become local policy without a local review (ADR-0030).
// An import is all-or-nothing and never overwrites: a conflicting id refuses the whole import.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../workflows/state-root.js';
import { canonicalJson } from './bundle.js';
import {
  EngineeringMemoryEntrySchema,
  Errors,
  err,
  KNOWLEDGE_NAMESPACE,
  ok,
  type EngineeringMemoryEntry,
  type KnowledgeBundle,
  type Result,
} from '@agentic-sdlc-kit/contracts';

export function namespaceStorePath(projectRoot: string, namespace: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'shared', namespace, 'entries.json');
}

async function readStoredEntries(file: string): Promise<Result<EngineeringMemoryEntry[]>> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the namespace store', { file }, cause));
  }
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid('the namespace store is not valid JSON', { file }, cause));
  }
  if (!Array.isArray(list)) return err(Errors.contractInvalid('the namespace store must be a JSON array', { file }));
  const entries: EngineeringMemoryEntry[] = [];
  for (const item of list) {
    const parsed = EngineeringMemoryEntrySchema.safeParse(item);
    if (!parsed.success) return err(Errors.contractInvalid('a namespace store entry failed validation', { file }));
    entries.push(parsed.data);
  }
  return ok(entries);
}

export async function readNamespaceEntries(
  projectRoot: string,
  namespace: string,
): Promise<Result<EngineeringMemoryEntry[]>> {
  if (!KNOWLEDGE_NAMESPACE.test(namespace)) {
    return err(Errors.contractInvalid('namespace must be a short kebab-case name', { namespace }));
  }
  return readStoredEntries(namespaceStorePath(projectRoot, namespace));
}

export interface ImportSummary {
  readonly namespace: string;
  readonly added: string[];
  readonly unchanged: string[];
}

interface Merge {
  readonly store: Map<string, EngineeringMemoryEntry>;
  readonly added: string[];
  readonly unchanged: string[];
  readonly conflicts: string[];
}

/** Merges incoming entries into the stored ones. Nothing is overwritten: a differing id is a conflict. */
function mergeEntries(existing: readonly EngineeringMemoryEntry[], incoming: readonly EngineeringMemoryEntry[]): Merge {
  const store = new Map(existing.map((e) => [e.id, e] as const));
  const merge: Merge = { store, added: [], unchanged: [], conflicts: [] };
  for (const entry of incoming) {
    const current = store.get(entry.id);
    if (current === undefined) {
      store.set(entry.id, entry);
      merge.added.push(entry.id);
    } else if (canonicalJson(current) === canonicalJson(entry)) {
      merge.unchanged.push(entry.id);
    } else {
      merge.conflicts.push(entry.id);
    }
  }
  return merge;
}

/** Adds a verified bundle to its namespace. An id already present with the same content is unchanged. */
export async function importKnowledgeBundle(
  projectRoot: string,
  bundle: KnowledgeBundle,
  namespace: string,
): Promise<Result<ImportSummary>> {
  if (!KNOWLEDGE_NAMESPACE.test(namespace)) {
    return err(Errors.contractInvalid('namespace must be a short kebab-case name', { namespace }));
  }
  if (bundle.namespace !== namespace) {
    return err(Errors.contractInvalid(`the bundle belongs to namespace ${bundle.namespace}, not ${namespace}`));
  }
  const existing = await readNamespaceEntries(projectRoot, namespace);
  if (!existing.ok) return existing;
  const merge = mergeEntries(existing.value, bundle.entries);
  if (merge.conflicts.length > 0) {
    return err(Errors.contractInvalid(`import refused: these ids exist in ${namespace} with different content: ${merge.conflicts.join(', ')}`));
  }
  if (merge.added.length > 0) {
    const written = await writeStoredEntries(namespaceStorePath(projectRoot, namespace), [...merge.store.values()]);
    if (!written.ok) return written;
  }
  return ok({ namespace, added: merge.added, unchanged: merge.unchanged });
}

/** Writes the whole file atomically: a temporary file, then a rename. */
async function writeStoredEntries(file: string, entries: readonly EngineeringMemoryEntry[]): Promise<Result<string>> {
  const tmp = `${file}.tmp-${process.pid}`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    return err(Errors.internal('cannot write the namespace store', { file }, cause));
  }
  return ok(file);
}
