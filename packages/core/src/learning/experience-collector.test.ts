// packages/core/src/learning/experience-collector.test.ts
//
// D2 (SMP-001): a missing experiences.json is an empty collector. A file that exists but cannot be
// parsed or validated is an explicit error that names the file, and the file is left untouched.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { KitError, Result } from '@agentic-sdlc-kit/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExperienceCollector } from './experience-collector.js';

const validRecord = {
  id: 'EXP-001',
  workflowId: 'feature',
  featureId: 'FEATURE-001',
  stack: 'node-typescript',
  outcome: 'failure',
  phases: [{ name: 'implementation', status: 'failed', durationMs: 500 }],
  failureSummary: 'AssertionError',
  timestamp: '2026-01-01T00:00:00.000Z',
};

function errorOf(result: Result<unknown>): KitError {
  if (result.ok) throw new Error(`expected an error, got ${JSON.stringify(result.value)}`);
  return result.error;
}

let root: string;
let file: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-core-experiences-'));
  file = path.join(root, '.ai-kit', 'state', 'experiences.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('ExperienceCollector.loadFromDisk (D2)', () => {
  it('treats a missing file as an empty collector and creates nothing', async () => {
    await fs.rm(path.dirname(file), { recursive: true, force: true });
    const collector = new ExperienceCollector();
    expect(await collector.loadFromDisk(root)).toEqual({ ok: true, value: 0 });
    expect(collector.size).toBe(0);
    await expect(fs.access(file)).rejects.toThrow();
  });

  it('loads a valid file and reports how many records it holds', async () => {
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, records: [validRecord] }), 'utf8');
    const collector = new ExperienceCollector();
    expect(await collector.loadFromDisk(root)).toEqual({ ok: true, value: 1 });
    expect(collector.size).toBe(1);
  });

  it('reports invalid JSON as an error that names the file and leaves it untouched', async () => {
    const corrupt = '{ "schemaVersion": 1, "records": [';
    await fs.writeFile(file, corrupt, 'utf8');
    const collector = new ExperienceCollector();
    const error = errorOf(await collector.loadFromDisk(root));
    expect(error.code).toBe('CONTRACT_INVALID');
    expect(error.message).toContain(file);
    expect(collector.size).toBe(0);
    expect(await fs.readFile(file, 'utf8')).toBe(corrupt);
  });

  it('reports a relative KIT_STATE_DIR as an error that names the setting, not a rejection', async () => {
    const previous = process.env.KIT_STATE_DIR;
    process.env.KIT_STATE_DIR = 'relative/state';
    try {
      const error = errorOf(await new ExperienceCollector().loadFromDisk(root));
      expect(error.code).toBe('CONTRACT_INVALID');
      expect(error.message).toContain('KIT_STATE_DIR');
    } finally {
      if (previous === undefined) delete process.env.KIT_STATE_DIR;
      else process.env.KIT_STATE_DIR = previous;
    }
  });

  it('reports a schema violation with the offending field and the file', async () => {
    const bad = { ...validRecord, outcome: 'bogus' };
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, records: [bad] }), 'utf8');
    const error = errorOf(await new ExperienceCollector().loadFromDisk(root));
    expect(error.message).toContain(file);
    expect(error.message).toContain('records.0.outcome');
  });
});
