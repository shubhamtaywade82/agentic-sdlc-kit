// `kit routing choose` (issue #48, ADR-0054): reads the local evidence, decides, and returns a
// RoutingChoice that satisfies its contract. A corrupt store is refused, never read as an empty table.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RoutingChoiceSchema, type MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chooseRouting } from './choose.js';
import { appendObservations, routingObservationsFile } from './store.js';

const obs = (i: number, model: string, effort: 'low' | 'high' = 'low'): MeasuredRoutingObservation => ({
  schemaVersion: 1,
  id: `o-${model}-${i}`,
  occurredAt: '2026-11-28T10:00:00.000Z',
  taskType: 'feature',
  model,
  effort,
  verdict: 'passed',
  tokensIn: 100,
  tokensOut: 50,
  costUnits: 1,
  latencyMs: 900,
});
const passing = (model: string, n: number, effort: 'low' | 'high' = 'low') =>
  Array.from({ length: n }, (_, i) => obs(i, model, effort));

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-core-choose-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('chooseRouting (kit routing choose, #48)', () => {
  it('names no model when there is no evidence and no policy default', async () => {
    const res = await chooseRouting(root, { taskType: 'feature' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toMatchObject({ mode: 'suggest-only', model: null, precedence: 'no-model', suggestion: null });
  });

  it('returns an explicit request unchanged, with no suggestion', async () => {
    const res = await chooseRouting(root, { taskType: 'feature', requestedModel: 'user-pick' });
    expect(res.ok && res.value).toMatchObject({ model: 'user-pick', precedence: 'explicit', suggestion: null });
  });

  it('refuses a requested model that is not an identifier, as a result rather than a throw', async () => {
    const res = await chooseRouting(root, { taskType: 'feature', requestedModel: 'not a model!' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not a model identifier/);
  });

  it('suggest-only names the policy default and reports the cell the table would choose', async () => {
    await appendObservations(root, passing('strong-model', 30));
    const res = await chooseRouting(root, { taskType: 'feature', settings: { defaultModel: 'default-model' } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toMatchObject({ mode: 'suggest-only', model: 'default-model', precedence: 'policy-default' });
    expect(res.value.suggestion?.model).toBe('strong-model');
  });

  it('refuses to read a corrupt store rather than report an empty table', async () => {
    await appendObservations(root, passing('strong-model', 1));
    await fs.appendFile(routingObservationsFile(root), 'not json\n');
    const res = await chooseRouting(root, { taskType: 'feature' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/line 2/);
  });

  it('every decision satisfies the RoutingChoice contract', async () => {
    await appendObservations(root, passing('strong-model', 30, 'high'));
    const res = await chooseRouting(root, {
      taskType: 'feature',
      settings: { mode: 'measured', defaultModel: 'default-model', defaultEffort: 'medium' },
    });
    expect(res.ok && RoutingChoiceSchema.safeParse(res.value).success).toBe(true);
  });
});
