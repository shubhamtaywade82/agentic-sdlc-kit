// packages/core/src/planning/likely-file-overlap.ts
//
// #402: a later task that lists a file an earlier task also lists changes
// that file when it completes, so the earlier task's final check no longer
// matches the tree. The feature gate (findStaleTasks) hashes each completed
// task's likelyFiles, so that earlier task is then refused as stale. The plan
// is still valid; these pairs are reported so the planner can split the files
// or reorder the work before a run starts.

export interface LikelyFileOverlap {
  readonly earlier: string;
  readonly later: string;
  /** Files both tasks list, sorted so the result does not depend on list order. */
  readonly files: readonly string[];
}

interface TaskFiles {
  readonly id: string;
  readonly likelyFiles: readonly string[];
}

/** Every earlier-later pair in execution order that shares at least one likely file. */
export function findLikelyFileOverlaps(
  tasks: readonly TaskFiles[],
  executionOrder: readonly string[],
): LikelyFileOverlap[] {
  const filesById = new Map(tasks.map((t) => [t.id, new Set(t.likelyFiles)] as const));
  const overlaps: LikelyFileOverlap[] = [];
  for (let i = 0; i < executionOrder.length; i++) {
    for (let j = i + 1; j < executionOrder.length; j++) {
      const earlier = executionOrder[i]!;
      const later = executionOrder[j]!;
      const earlierFiles = filesById.get(earlier);
      const laterFiles = filesById.get(later);
      if (!earlierFiles || !laterFiles) continue;
      const files = [...laterFiles].filter((f) => earlierFiles.has(f)).sort();
      if (files.length > 0) overlaps.push({ earlier, later, files });
    }
  }
  return overlaps;
}
