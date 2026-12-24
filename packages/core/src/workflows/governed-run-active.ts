// packages/core/src/workflows/governed-run-active.ts
//
// One fail-closed predicate for "is a Kit-governed run active?". The host TDD
// gate and the work route both consume it, so they cannot disagree — or fail
// open differently — on corrupt or unreadable run state.

import { promises as fs } from 'node:fs';
import { featureRunsDir, loadFeatureRunState } from './tdd-run-store.js';

export interface GovernedRuns {
  readonly active: string[];
  readonly unreadable: string[];
}

export async function governedRuns(projectRoot: string): Promise<GovernedRuns> {
  const dir = featureRunsDir(projectRoot);
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { active: [], unreadable: [] };
    }
    return { active: [], unreadable: [dir] };
  }
  const active: string[] = [];
  const unreadable: string[] = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const id = entry.slice(0, -'.json'.length);
    const state = await loadFeatureRunState(projectRoot, id);
    if (!state.ok) unreadable.push(id);
    else if (Object.values(state.value.tasks).some((task) => task.phase !== 'completed')) active.push(id);
  }
  return { active: active.sort(), unreadable: unreadable.sort() };
}

/** Fail closed: an unreadable run store counts as an active governed run. */
export function governedRunActive(runs: GovernedRuns): boolean {
  return runs.active.length > 0 || runs.unreadable.length > 0;
}
