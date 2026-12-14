// SPEC §6.3 rule 5 — every transition writes a checkpoint. The
// application workflow persists on every transition (one changeLog entry
// per save), so every save must land a digest-verified checkpoint beside
// the authoritative file. An edited checkpoint is corrupt evidence.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ApplicationPersistence } from '@agentic-sdlc-kit/contracts';
import { saveApplicationWorkflow, loadApplicationWorkflow } from './persistence.js';
import { readStateCheckpoint } from '../tdd-run-checkpoint.js';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-app-checkpoint-'));
}

function basePersistence(): ApplicationPersistence {
  return {
    schemaVersion: 1,
    state: {
      schemaVersion: 1,
      runId: 'RUN-001',
      status: 'in_progress',
      stage: 'intake',
      stageHistory: [{ stage: 'intake', enteredAt: '2026-01-01T00:00:00.000Z' }],
      revisions: [],
    },
    context: { openDecisions: [] },
    changeLog: [],
  };
}

const ENTRY = {
  id: 'chg-001',
  at: '2026-01-01T00:00:00.000Z',
  kind: 'stage-entered',
  summary: 'entered intake',
} as const;

describe('application workflow checkpoints (SPEC §6.3)', () => {
  it('writes a digest-verifying checkpoint on every save', async () => {
    const root = await tempRoot();
    try {
      const saved = await saveApplicationWorkflow(root, basePersistence(), { ...ENTRY });
      expect(saved.ok).toBe(true);

      const checkpoint = await readStateCheckpoint(
        path.join(root, '.ai-kit', 'state', 'application-workflow.json'),
      );
      expect(checkpoint.ok).toBe(true);
      if (!checkpoint.ok) return;
      const state = checkpoint.value as { state: { changeLog: unknown[] } };
      expect(state.state.changeLog).toHaveLength(1);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('the checkpoint mirrors the latest save, not an earlier one', async () => {
    const root = await tempRoot();
    try {
      const first = await saveApplicationWorkflow(root, basePersistence(), { ...ENTRY });
      expect(first.ok).toBe(true);
      // The caller resumes from what actually landed — the reload is the
      // round-trip the checkpoint must mirror.
      const reloaded = await loadApplicationWorkflow(root);
      expect(reloaded.ok).toBe(true);
      if (!reloaded.ok) return;
      const second = await saveApplicationWorkflow(root, reloaded.value, {
        ...ENTRY,
        id: 'chg-002',
        kind: 'stage-exited',
      });
      expect(second.ok).toBe(true);

      const checkpoint = await readStateCheckpoint(
        path.join(root, '.ai-kit', 'state', 'application-workflow.json'),
      );
      expect(checkpoint.ok).toBe(true);
      if (!checkpoint.ok) return;
      const state = checkpoint.value as { state: { changeLog: unknown[] } };
      expect(state.state.changeLog).toHaveLength(2);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('an edited checkpoint reads as corrupt, never as fresh state', async () => {
    const root = await tempRoot();
    try {
      const saved = await saveApplicationWorkflow(root, basePersistence(), { ...ENTRY });
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;

      const checkpointPath = path.join(
        root,
        '.ai-kit',
        'state',
        'application-workflow.json.checkpoint',
      );
      const exists = await fs.stat(checkpointPath).then(
        () => true,
        () => false,
      );
      expect(exists).toBe(true);
      if (!exists) return;
      const edited = JSON.parse(await fs.readFile(checkpointPath, 'utf8')) as {
        state: { changeLog: unknown[] };
      };
      edited.state.changeLog = [];
      await fs.writeFile(checkpointPath, JSON.stringify(edited, null, 2));

      const read = await readStateCheckpoint(
        path.join(root, '.ai-kit', 'state', 'application-workflow.json'),
      );
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.message).toMatch(/digest|corrupt/i);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
