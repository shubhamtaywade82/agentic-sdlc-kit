// NEMESIS T1.5 — run state is checkpointed and corruption fails closed.
//
// The run state is the authority for phase decisions, so a truncated or
// edited file must never be mistaken for a fresh run. Every save writes
// a checkpoint whose digest covers the exact state; a checkpoint whose
// state no longer matches its digest is refused, and a corrupt state
// file is reported without being overwritten.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TddStepRecord } from '../tdd/cycle.js';
import {
  featureRunCheckpointPath,
  featureRunPath,
  loadFeatureRunState,
  readFeatureRunCheckpoint,
  saveFeatureRunState,
} from './tdd-run-store.js';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-state-recovery-'));
}

const RECORD: TddStepRecord = {
  phase: 'red',
  status: 'failed',
  timestamp: '2026-01-01T00:00:00.000Z',
};

function baseState() {
  return {
    schemaVersion: 2 as const,
    featureId: 'FEATURE-001',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: {
      'TASK-001': { taskId: 'TASK-001', phase: 'green' as const, records: [RECORD] },
    },
  };
}

function digestOf(state: unknown): string {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

describe('NEMESIS T1.5 — checkpoints and corruption', () => {
  it('writes a checkpoint whose digest verifies the saved state', async () => {
    const root = await tempRoot();
    try {
      await saveFeatureRunState(root, baseState());

      const checkpoint = await readFeatureRunCheckpoint(root, 'FEATURE-001');
      expect(checkpoint.ok).toBe(true);
      if (!checkpoint.ok) return;
      expect(checkpoint.value.stateDigest).toBe(digestOf(checkpoint.value.state));
      expect(checkpoint.value.state.tasks['TASK-001']?.phase).toBe('green');
      expect(checkpoint.value.savedAt).toBeTruthy();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('refuses a checkpoint whose state was edited after it was saved', async () => {
    const root = await tempRoot();
    try {
      await saveFeatureRunState(root, baseState());
      const checkpointPath = featureRunCheckpointPath(root, 'FEATURE-001');
      const exists = await fs.stat(checkpointPath).then(
        () => true,
        () => false,
      );
      expect(exists).toBe(true);
      if (!exists) return;
      const checkpoint = JSON.parse(await fs.readFile(checkpointPath, 'utf8')) as {
        state: { tasks: Record<string, { phase: string }> };
      };
      checkpoint.state.tasks['TASK-001']!.phase = 'completed';
      await fs.writeFile(checkpointPath, JSON.stringify(checkpoint, null, 2));

      const read = await readFeatureRunCheckpoint(root, 'FEATURE-001');
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.message).toMatch(/digest|corrupt/i);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('reports a truncated run state without overwriting it', async () => {
    const root = await tempRoot();
    try {
      await saveFeatureRunState(root, baseState());
      const statePath = featureRunPath(root, 'FEATURE-001');
      const truncated = '{"schemaVersion":2,"featureId":"FEATURE-001","tasks":';
      await fs.writeFile(statePath, truncated);

      const loaded = await loadFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(false);
      expect(await fs.readFile(statePath, 'utf8')).toBe(truncated);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
