// packages/core/src/workflows/tdd-run-store.test.ts
//
// WF-01(a): the run-state record chain. The state is the AUTHORITY for
// phase decisions, so forged or spliced records must fail the load.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TddStepRecord } from '../tdd/cycle.js';
import { chainRecords, verifyRecordChain, RECORD_CHAIN_GENESIS, recordDigest } from '../tdd/record-chain.js';
import { assertSafeIdSegment, featureRunPath, loadFeatureRunState, saveFeatureRunState } from './tdd-run-store.js';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-run-store-'));
}

function baseState(root: string) {
  return {
    schemaVersion: 2 as const,
    featureId: 'FEATURE-001',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: {} as Record<string, { taskId: string; phase: 'red' | 'green' | 'refactor' | 'completed'; records: TddStepRecord[] }>,
    ...(root ? {} : {}),
  };
}

const record = (phase: TddStepRecord['phase'], status: TddStepRecord['status']): TddStepRecord => ({
  phase,
  status,
  timestamp: '2026-01-01T00:00:00.000Z',
});

describe('record chain (WF-01a)', () => {
  it('chains records: each hash covers its content plus the previous hash', () => {
    const chained = chainRecords([record('red', 'failed'), record('green', 'passed')]);
    expect(chained[0]?.recordHash).toBe(
      recordDigest({ phase: 'red', status: 'failed', timestamp: chained[0]!.timestamp }, RECORD_CHAIN_GENESIS),
    );
    expect(chained[1]?.recordHash).toBe(
      recordDigest({ phase: 'green', status: 'passed', timestamp: chained[1]!.timestamp }, chained[0]!.recordHash!),
    );
    expect(verifyRecordChain(chained).status).toBe('chained');
  });

  it('chainRecords is idempotent over already-chained histories', () => {
    const once = chainRecords([record('red', 'failed'), record('green', 'passed')]);
    const twice = chainRecords(once);
    expect(twice).toEqual(once);
  });

  it('a fully-unhashed history verifies as legacy, not tampered', () => {
    const chain = verifyRecordChain([record('red', 'failed'), record('green', 'passed')]);
    expect(chain.status).toBe('unhashed');
  });

  it('a mutated status breaks the chain at its position', () => {
    const chained = chainRecords([record('red', 'failed'), record('green', 'passed')]);
    const tampered: TddStepRecord[] = [
      { ...chained[0]!, status: 'passed' }, // 'failed' flipped to 'passed' without re-hashing
      chained[1]!,
    ];
    const chain = verifyRecordChain(tampered);
    expect(chain.status).toBe('broken');
    expect(chain.firstBrokenIndex).toBe(1);
  });

  it('a spliced-in record without a hash makes a mixed chain read as broken', () => {
    const chained = chainRecords([record('red', 'failed')]);
    const spliced = [...chained, record('green', 'passed')]; // no recordHash on the new tail
    const chain = verifyRecordChain(spliced);
    expect(chain.status).toBe('broken');
  });

  it('save→load round-trips a chained state', async () => {
    const root = await tempRoot();
    try {
      const state = baseState(root);
      state.tasks['TASK-001'] = {
        taskId: 'TASK-001',
        phase: 'green',
        records: [record('red', 'failed'), record('green', 'passed')],
      };
      await saveFeatureRunState(root, state);
      const loaded = await loadFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      const loadedRecords = loaded.value.tasks['TASK-001']?.records ?? [];
      expect(verifyRecordChain(loadedRecords).status).toBe('chained');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a tampered state file fails the load with the tamper message', async () => {
    const root = await tempRoot();
    try {
      const state = baseState(root);
      state.tasks['TASK-001'] = {
        taskId: 'TASK-001',
        phase: 'completed',
        records: [record('red', 'failed'), record('green', 'passed'), record('refactor', 'passed')],
      };
      await saveFeatureRunState(root, state);

      // Attacker: flip the Red record to 'passed' in the JSON, leave the hash.
      const file = featureRunPath(root, 'FEATURE-001');
      const raw = JSON.parse(await fs.readFile(file, 'utf8'));
      raw.tasks['TASK-001'].records[0].status = 'passed';
      await fs.writeFile(file, JSON.stringify(raw, null, 2) + '\n', 'utf8');

      const loaded = await loadFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(false);
      if (loaded.ok) return;
      expect(loaded.error.message).toContain('record-chain verification');
      expect(loaded.error.message).toContain('TASK-001');
      expect(loaded.error.message).toContain('record 1');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a legacy (pre-WF-01a) state file without hashes still loads', async () => {
    const root = await tempRoot();
    try {
      const state = baseState(root);
      state.tasks['TASK-001'] = {
        taskId: 'TASK-001',
        phase: 'green',
        records: [record('red', 'failed'), record('green', 'passed')], // no recordHash anywhere
      };
      const file = featureRunPath(root, 'FEATURE-001');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(state, null, 2) + '\n', 'utf8');
      const loaded = await loadFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('featureRunPath safety', () => {
  it('should refuse a feature id that escapes the state directory', () => {
    for (const id of ['../x', 'a/b', 'a\\b', '..', '.', 'x\0y']) {
      expect(() => featureRunPath('/repo', id)).toThrow(/Invalid feature id/);
    }
  });

  it('should accept the feature ids that work today', () => {
    for (const id of ['FEAT-1', 'BUG-001', 'feat.2', 'my feature']) {
      expect(featureRunPath('/repo', id)).toBe(
        path.join('/repo', '.ai-kit', 'state', 'feature-runs', `${id}.json`),
      );
    }
  });

  it('assertSafeIdSegment names the label and JSON-quotes the offending id', () => {
    expect(() => assertSafeIdSegment('../x')).toThrow(/feature id "\.\.\/x"/);
    expect(() => assertSafeIdSegment('a/b', 'run id')).toThrow(/run id "a\/b"/);
  });
});
