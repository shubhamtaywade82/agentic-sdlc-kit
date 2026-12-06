// packages/core/src/knowledge/export.ts
//
// `kit knowledge export --dry-run` (ADR-0027, amended for issue #50). Builds the manifest of graduated
// memory entries a repository would share. Only an entry that a hold-out bench delta graduated
// (ADR-0030) is exportable: a human-authored rule has no delta and stays local. Every exported text is
// scanned first. Read-only and offline: nothing is written and nothing is contacted. An entry that fails
// the scan is refused by id, never by its content.

import { detectSecrets } from '../secret-guard/detector.js';
import { readEngineeringMemory } from '../learning/engineering-store.js';
import type { EngineeringMemoryEntry, Result } from '@agentic-sdlc-kit/contracts';
import { Errors, err, ok } from '@agentic-sdlc-kit/contracts';

export interface ExportManifest {
  readonly schemaVersion: 1;
  readonly mode: 'dry-run';
  readonly filesWritten: 0;
  readonly namespace: string;
  readonly shared: { id: string; title: string }[];
  // Entries that did not graduate. They are counted, never listed in full.
  readonly keptLocal: number;
  // Entries refused by the secret scan. Named by id only; the matched text is never echoed.
  readonly refused: { id: string; reason: string }[];
  readonly scanned: number;
}

const NAMESPACE = /^[a-z][a-z0-9-]{1,40}$/;

/** A graduated entry carries the delta that proved it helps. Any other entry stays local (ADR-0030). */
export function isExportable(entry: EngineeringMemoryEntry): boolean {
  return entry.lifecycle?.state === 'graduated' && entry.lifecycle.delta !== undefined;
}

/**
 * Scans one text. A scanner failure refuses the entry: an unscanned text must never leave the
 * repository (ADR-0027, item 3).
 */
function scanField(field: string, text: string): string | null {
  try {
    return detectSecrets(text, 'file-read').length > 0 ? `the ${field} matched a secret pattern` : null;
  } catch {
    return `the ${field} could not be scanned`;
  }
}

function scanEntry(entry: EngineeringMemoryEntry): string | null {
  const fields: [string, string][] = [
    ['title', entry.title],
    ['content', entry.content],
    ['tags', entry.tags.join('\n')],
  ];
  for (const [field, text] of fields) {
    const reason = scanField(field, text);
    if (reason !== null) return reason;
  }
  return null;
}

/** Pure given the entries: builds the manifest. */
export function buildExportManifest(entries: readonly EngineeringMemoryEntry[], namespace: string): ExportManifest {
  const shared: { id: string; title: string }[] = [];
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
    shared.push({ id: entry.id, title: entry.title });
  }
  return {
    schemaVersion: 1,
    mode: 'dry-run',
    filesWritten: 0,
    namespace,
    shared: shared.sort((a, b) => a.id.localeCompare(b.id)),
    keptLocal,
    refused: refused.sort((a, b) => a.id.localeCompare(b.id)),
    scanned: entries.length,
  };
}

export async function knowledgeExportDryRun(
  projectRoot: string,
  namespace: string,
): Promise<Result<ExportManifest>> {
  if (!NAMESPACE.test(namespace)) {
    return err(Errors.contractInvalid('namespace must be a short kebab-case name', { namespace }));
  }
  const memory = await readEngineeringMemory(projectRoot);
  if (!memory.ok) return memory;
  return ok(buildExportManifest(memory.value, namespace));
}
