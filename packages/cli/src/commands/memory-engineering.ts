// packages/cli/src/commands/memory-engineering.ts
//
// `kit memory --engineering [query] [--json]`: the canonical engineering memory, with the graduation
// state of each entry and the bench evidence behind it (issue #47, ADR-0030). Read-only. The default
// `kit memory` view reads the legacy store and does not show these entries.

import { lifecycleOf, readEngineeringMemory } from '@agentic-sdlc-kit/core';
import type { EngineeringMemoryEntry } from '@agentic-sdlc-kit/contracts';
import type { CommandContext, CommandResult } from './types.js';

const signed = (n: number, digits: number): string => `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;

function evidenceLine(entry: EngineeringMemoryEntry): string {
  const delta = lifecycleOf(entry).delta;
  if (delta === undefined) return '    evidence: none (no hold-out bench delta recorded)';
  return (
    `    evidence: ${delta.suiteName}@${delta.suiteVersion} hold-out ` +
    `${delta.baselineSuccessRate.toFixed(3)} -> ${delta.candidateSuccessRate.toFixed(3)} ` +
    `(delta ${signed(delta.successDelta, 3)}, 95% CI [${signed(delta.successDeltaLowerBound, 3)}, ` +
    `${signed(delta.successDeltaUpperBound, 3)}]), ${delta.holdoutRuns} runs, ` +
    `cost ${signed(delta.costDeltaPct, 1)}%, evaluated ${delta.evaluatedAt}, ` +
    `report sha256:${delta.reportDigest.slice(0, 12)}`
  );
}

function entryBlock(entry: EngineeringMemoryEntry): string[] {
  const { state, consecutiveRegressions } = lifecycleOf(entry);
  const regressions = consecutiveRegressions > 0 ? `, regressions ${consecutiveRegressions}` : '';
  return [
    `  [${entry.level.toUpperCase()}] ${entry.id} (${entry.scope}) - state: ${state}${regressions}`,
    `    ${entry.title}`,
    evidenceLine(entry),
    '',
  ];
}

/** Case-insensitive match on title or content. An empty query matches every entry. */
export function matchEngineering(
  entries: readonly EngineeringMemoryEntry[],
  query: string,
): EngineeringMemoryEntry[] {
  const q = query.toLowerCase();
  return entries.filter(
    (e) => q === '' || e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q),
  );
}

function formatEngineering(results: readonly EngineeringMemoryEntry[]): string {
  if (results.length === 0) return 'No matching engineering memory entries.\n';
  return [`Found ${results.length} engineering memory entries:`, ...results.flatMap(entryBlock)].join('\n');
}

export async function engineeringView(
  ctx: CommandContext,
  query: string,
  isJson: boolean,
): Promise<CommandResult> {
  const memory = await readEngineeringMemory(ctx.cwd);
  if (!memory.ok) {
    ctx.stderr(`kit memory: ${memory.error.message}\n`);
    return { exitCode: 1, message: memory.error.message };
  }
  const results = matchEngineering(memory.value, query);
  ctx.stdout(isJson ? `${JSON.stringify(results, null, 2)}\n` : formatEngineering(results));
  return { exitCode: 0 };
}
