// packages/core/src/workflows/governed-run-active.test.ts
//
// The shared fail-closed governed-run predicate (KIT-E1): active runs, all
// completed, corrupt/unreadable state, a missing directory and a fix run.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { governedRunActive, governedRuns } from './governed-run-active.js';
import {
  featureRunPath,
  featureRunsDir,
  saveFeatureRunState,
  type TaskTddPhase,
} from './tdd-run-store.js';

let project = '';
let configHome = '';

beforeEach(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-governed-run-'));
  configHome = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-governed-config-'));
  vi.stubEnv('KIT_STATE_DIR', '');
  vi.stubEnv('XDG_CONFIG_HOME', configHome);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(project, { recursive: true, force: true });
  await fs.rm(configHome, { recursive: true, force: true });
});

async function saveRun(featureId: string, phase: TaskTddPhase): Promise<void> {
  await saveFeatureRunState(project, {
    schemaVersion: 2,
    featureId,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: { 'TASK-001': { taskId: 'TASK-001', phase, records: [] } },
  });
}

describe('governedRuns', () => {
  it('should list active runs sorted when any task is not completed', async () => {
    await saveRun('FEATURE-002', 'red');
    await saveRun('FEATURE-001', 'green');
    expect(await governedRuns(project)).toEqual({
      active: ['FEATURE-001', 'FEATURE-002'],
      unreadable: [],
    });
    expect(governedRunActive(await governedRuns(project))).toBe(true);
  });

  it('should report no active runs when every task is completed', async () => {
    await saveRun('FEATURE-001', 'completed');
    expect(await governedRuns(project)).toEqual({ active: [], unreadable: [] });
    expect(governedRunActive(await governedRuns(project))).toBe(false);
  });

  it('should report corrupt run JSON as unreadable and fail closed', async () => {
    const file = featureRunPath(project, 'FEATURE-BAD');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json', 'utf8');
    expect(await governedRuns(project)).toEqual({
      active: [],
      unreadable: ['FEATURE-BAD'],
    });
    expect(governedRunActive(await governedRuns(project))).toBe(true);
  });

  it('should treat a missing runs directory as no runs', async () => {
    expect(await governedRuns(project)).toEqual({ active: [], unreadable: [] });
    expect(governedRunActive(await governedRuns(project))).toBe(false);
  });

  it('should report a non-ENOENT directory read error as unreadable and fail closed', async () => {
    const dir = featureRunsDir(project);
    await fs.mkdir(path.dirname(dir), { recursive: true });
    await fs.writeFile(dir, 'not a directory', 'utf8');
    expect(await governedRuns(project)).toEqual({ active: [], unreadable: [dir] });
    expect(governedRunActive(await governedRuns(project))).toBe(true);
  });

  it('should treat a fix run as governed when a task is not completed', async () => {
    await saveRun('BUG-001', 'red');
    expect(await governedRuns(project)).toEqual({ active: ['BUG-001'], unreadable: [] });
    expect(governedRunActive(await governedRuns(project))).toBe(true);
  });
});
