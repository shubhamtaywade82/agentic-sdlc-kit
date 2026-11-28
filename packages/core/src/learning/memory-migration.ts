// packages/core/src/learning/memory-migration.ts
//
// Maps the legacy MemoryEntry records to EngineeringMemoryEntry (ADR-0025). The mapping is
// reported, not hidden: every field that cannot be carried over exactly is listed in `lossy`.

import type { EngineeringMemoryEntry, MemoryEntry } from '@agentic-sdlc-kit/contracts';

export interface MigrationResult {
  readonly entries: EngineeringMemoryEntry[];
  // One line per legacy entry that lost information, naming what was lost.
  readonly lossy: string[];
}

const LEVEL: Readonly<Record<MemoryEntry['type'], EngineeringMemoryEntry['level']>> = {
  episodic: 'episodic',
  semantic: 'semantic',
  procedural: 'procedural',
};

export function migrateMemoryEntries(legacy: readonly MemoryEntry[]): MigrationResult {
  const entries: EngineeringMemoryEntry[] = [];
  const lossy: string[] = [];
  for (const m of legacy) {
    entries.push({
      schemaVersion: 1,
      id: m.id,
      level: LEVEL[m.type],
      scope: 'project',
      scopeId: 'project',
      title: m.summary,
      content: m.content,
      source: { episodeIds: [], derivation: 'automatic' },
      confidence: m.confidence,
      createdAt: m.createdAt,
      tags: [`domain:${m.domain}`, ...m.provenance.map((p) => `provenance:${p}`)],
      usage: { appliedCount: m.appliedCount, successCount: m.successCount },
    });
    if (m.provenance.length > 0) {
      lossy.push(`${m.id}: provenance strings kept as tags, not promoted to episode ids (they are not verifiable ids)`);
    }
  }
  return { entries, lossy };
}
