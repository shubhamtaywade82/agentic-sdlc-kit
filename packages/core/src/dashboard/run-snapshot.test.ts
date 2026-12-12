// packages/core/src/dashboard/run-snapshot.test.ts
//
// The collector must report what it could not read — never drop it silently
// and never fill it in. These cases pin the three honest outcomes.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectRunSnapshots } from './run-snapshot.js';
import { FEATURE_RUN_SCHEMA_VERSION, saveFeatureRunState, type FeatureRunState } from '../workflows/tdd-run-store.js';

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'run-snapshot-'));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function runState(featureId: string): FeatureRunState {
  const now = '2026-12-12T10:00:00.000Z';
  return {
    schemaVersion: FEATURE_RUN_SCHEMA_VERSION,
    featureId,
    createdAt: now,
    updatedAt: now,
    tasks: { 'TASK-1': { taskId: 'TASK-1', phase: 'green', records: [] } },
  };
}

describe('collectRunSnapshots', () => {
  it('a project with no feature runs is ok with an empty list, not an error', async () => {
    const result = await collectRunSnapshots(root);
    expect(result).toEqual({ status: 'ok', items: [] });
  });

  it('a run whose plan cannot be loaded is reported as partial with the reason, not dropped silently', async () => {
    await saveFeatureRunState(root, runState('FEATURE-1'));
    const result = await collectRunSnapshots(root);
    expect(result.items).toEqual([]);
    expect(result.status).toBe('partial');
    expect(result.reason).toMatch(/^skipped 1 run\(s\): FEATURE-1: /);
  });

  it('a state root that cannot be read is unavailable, not an empty run list', async () => {
    // A regular file where the state directory should be: readdir fails with ENOTDIR.
    await fs.writeFile(path.join(root, '.ai-kit'), 'not a directory');
    const result = await collectRunSnapshots(root);
    expect(result.status).toBe('unavailable');
    expect(result.items).toEqual([]);
    expect(result.reason).toMatch(/^cannot read /);
  });
});
