import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BaselineSchema, type Baseline } from '@agentic-sdlc-kit/contracts';
import { BASELINE_RELATIVE, loadBaseline, writeBaseline } from './baseline.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-baseline-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const sample: Baseline = {
  schemaVersion: 1,
  capturedAt: '2026-11-28T00:00:00.000Z',
  revision: 'abc1234',
  entries: [{ ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: 'c'.repeat(64), count: 2 }],
};

describe('loadBaseline', () => {
  it('treats a missing baseline as accepting nothing', async () => {
    expect(await loadBaseline(root)).toEqual({ ok: true, value: { present: false, entries: [] } });
  });

  it('rejects invalid JSON', async () => {
    await mkdir(path.dirname(path.join(root, BASELINE_RELATIVE)), { recursive: true });
    await writeFile(path.join(root, BASELINE_RELATIVE), '{not json');
    const res = await loadBaseline(root);
    expect(res.ok).toBe(false);
  });

  it('rejects a schema-invalid baseline rather than ignoring it', async () => {
    await mkdir(path.dirname(path.join(root, BASELINE_RELATIVE)), { recursive: true });
    await writeFile(path.join(root, BASELINE_RELATIVE), JSON.stringify({ ...sample, schemaVersion: 9 }));
    expect((await loadBaseline(root)).ok).toBe(false);
  });
});

describe('writeBaseline', () => {
  it('round-trips a valid baseline', async () => {
    expect((await writeBaseline(root, sample)).ok).toBe(true);
    const loaded = await loadBaseline(root);
    expect(loaded.ok && loaded.value).toEqual({ present: true, entries: sample.entries });
  });

  it('refuses to write an invalid baseline', async () => {
    const bad = { ...sample, entries: [{ ...sample.entries[0]!, count: 0 }] };
    const res = await writeBaseline(root, bad as Baseline);
    expect(res.ok).toBe(false);
    expect(BaselineSchema.safeParse(bad).success).toBe(false);
  });
});
