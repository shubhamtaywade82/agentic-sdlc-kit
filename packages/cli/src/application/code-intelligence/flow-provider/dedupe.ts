// packages/cli/src/application/code-intelligence/flow-provider/dedupe.ts
//
// Caller deduplication across the direct and transitive lists of one impact answer.

import type { RfeNodeItem } from './wire.js';

const isFileLevel = (n: RfeNodeItem): boolean =>
  n.kind === 'file' || n.id.startsWith('source-reference:');

interface FileIndex {
  readonly symbolByFile: Map<string, RfeNodeItem>;
  readonly fileLevelByFile: Map<string, RfeNodeItem>;
}

/** The symbol defined in each file, and the file-level entry that represents each file. */
function indexByFile(all: readonly RfeNodeItem[]): FileIndex {
  const symbolByFile = new Map<string, RfeNodeItem>();
  for (const n of all)
    if (n.file && !isFileLevel(n) && !symbolByFile.has(n.file)) symbolByFile.set(n.file, n);
  const fileLevelByFile = new Map<string, RfeNodeItem>();
  for (const n of all) {
    if (!n.file || !isFileLevel(n)) continue;
    const held = fileLevelByFile.get(n.file);
    // The source-checked entry carries the verdict, so it represents the file over a plain file node.
    if (!held || (!held.id.startsWith('source-reference:') && n.id.startsWith('source-reference:')))
      fileLevelByFile.set(n.file, n);
  }
  return { symbolByFile, fileLevelByFile };
}

/** A file-level entry shadowed by a symbol or by the source check is dropped; a symbol takes its file's verdict. */
function foldNode(n: RfeNodeItem, index: FileIndex): RfeNodeItem | null {
  if (!n.file) return n;
  if (isFileLevel(n)) {
    const shadowedBySymbol = index.symbolByFile.has(n.file);
    const shadowedBySourceCheck =
      !n.id.startsWith('source-reference:') && index.fileLevelByFile.get(n.file)?.id !== n.id;
    return shadowedBySymbol || shadowedBySourceCheck ? null : n;
  }
  const verdict = index.fileLevelByFile.get(n.file);
  if (verdict?.verification !== 'confirmed' || n.verification === 'confirmed') return n;
  return {
    ...n,
    verification: 'confirmed',
    ...(verdict.relation ? { relation: verdict.relation } : {}),
    ...(verdict.lines ? { lines: verdict.lines } : {}),
  };
}

/** Folds one list, keeping the first node of each id; `taken` is shared so direct and transitive never repeat. */
function uniqueKept(
  list: readonly RfeNodeItem[],
  index: FileIndex,
  taken: Set<string>,
): RfeNodeItem[] {
  return list.flatMap((n) => {
    const kept = foldNode(n, index);
    if (!kept || taken.has(kept.id)) return [];
    taken.add(kept.id);
    return [kept];
  });
}

/**
 * One entry per caller. A node listed as direct is not repeated as transitive, and a file-level entry is folded into
 * the symbol defined in the same file, which keeps the source check's verdict when it is the stronger one.
 */
export function dedupeCallers(
  direct: readonly RfeNodeItem[],
  transitive: readonly RfeNodeItem[],
): { direct: RfeNodeItem[]; transitive: RfeNodeItem[] } {
  const index = indexByFile([...direct, ...transitive]);
  const seen = new Set<string>();
  return {
    direct: uniqueKept(direct, index, seen),
    transitive: uniqueKept(transitive, index, seen),
  };
}
