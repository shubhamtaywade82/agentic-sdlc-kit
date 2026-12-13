// packages/core/src/workflows/next-action/list.ts
// Directory scan of persisted feature runs, used by `kit next` with no feature id.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { featureRunPath, loadFeatureRunState, type FeatureRunState } from '../tdd-run-store.js';

export interface ActiveFeatureRun {
  readonly featureId: string;
  readonly state: FeatureRunState;
}

/**
 * List every persisted feature run state under
 * .ai-kit/state/feature-runs/. Unreadable files are skipped honestly
 * (reported via console-free error results is not possible for a
 * directory scan; the run's own commands will surface the corruption
 * when it is addressed). Used by `kit next` with no feature id.
 */
export async function listFeatureRunStates(projectRoot: string): Promise<ActiveFeatureRun[]> {
  const dir = path.dirname(featureRunPath(projectRoot, 'PROBE'));
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return [];
  }
  const runs: ActiveFeatureRun[] = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const featureId = entry.slice(0, -'.json'.length);
    const stateRes = await loadFeatureRunState(projectRoot, featureId);
    if (stateRes.ok) runs.push({ featureId, state: stateRes.value });
  }
  return runs;
}
