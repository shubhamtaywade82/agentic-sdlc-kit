// packages/core/src/knowledge/gate.ts
//
// The export gate (ADR-0027, ADR-0030), shared by the dry run, the bundle writer and the bundle reader.
// An entry is shareable only when a hold-out bench delta graduated it, and only when every text it
// carries passes the secret scan. A scanner failure refuses the entry: an unscanned text never leaves.

import type { EngineeringMemoryEntry } from '@agentic-sdlc-kit/contracts';
import { detectSecrets } from '../secret-guard/detector.js';

/** A graduated entry carries the delta that proved it helps. Any other entry stays local (ADR-0030). */
export function isExportable(entry: EngineeringMemoryEntry): boolean {
  return entry.lifecycle?.state === 'graduated' && entry.lifecycle.delta !== undefined;
}

/** Scans one text. Names the field on a match and never the matched text. */
function scanField(field: string, text: string): string | null {
  try {
    return detectSecrets(text, 'file-read').length > 0 ? `the ${field} matched a secret pattern` : null;
  } catch {
    return `the ${field} could not be scanned`;
  }
}

/** The reason this entry must not be shared, or null when every text it carries passes the scan. */
export function scanEntry(entry: EngineeringMemoryEntry): string | null {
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
