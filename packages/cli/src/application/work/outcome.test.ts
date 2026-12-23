import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkOutcomeSchema, type WorkOutcome, type WorkRoute } from '@agentic-sdlc-kit/contracts';
import { readonlyOutcome, recordOutcome, routeForOutcome, verifyAndRecord } from './outcome.js';
import {
  readonlyBaselinePath,
  startReadonly,
  type ReadonlyRoute,
  type VerifyReport,
} from './readonly.js';
import { routeRequest } from './route-request.js';

const ROUTE: ReadonlyRoute = {
  requestId: 'work-1',
  kind: 'explain',
  maturity: 'exploratory',
  verification: 'evidence-citations',
};

const PASSING: VerifyReport = {
  schemaVersion: 1,
  baseline: 'recorded',
  headUnchanged: true,
  changed: [],
  citations: { checked: 1, invalid: [] },
  limitations: ['Files that Git ignores are not covered.'],
  outcome: null,
};

function outcomeOf(report: Partial<VerifyReport>, route: Partial<ReadonlyRoute> = {}): WorkOutcome {
  const outcome = readonlyOutcome({ ...ROUTE, ...route }, { ...PASSING, ...report });
  return WorkOutcomeSchema.parse(outcome);
}

describe('readonlyOutcome', () => {
  it('completes a read-only explanation whose baseline, unchanged tree and valid citations all pass', () => {
    const outcome = outcomeOf({});
    expect(outcome).toMatchObject({ ...ROUTE, status: 'completed' });
    expect(outcome.evidence.map((e) => [e.type, e.supportsCompletion])).toEqual([
      ['check', true],
      ['citation', true],
    ]);
    expect(outcome.limitations).toEqual(PASSING.limitations);
  });

  it('is partially-completed when no explanation is given', () => {
    const outcome = outcomeOf({ citations: null });
    expect(outcome.status).toBe('partially-completed');
    expect(outcome.limitations.join(' ')).toContain('no explanation was given');
    expect(outcome.evidence.map((e) => e.type)).toEqual(['check']);
  });

  it('is partially-completed when the explanation has no source reference', () => {
    const outcome = outcomeOf({ citations: { checked: 0, invalid: [] } });
    expect(outcome.status).toBe('partially-completed');
    expect(outcome.limitations.join(' ')).toContain('no source reference');
    expect(outcome.evidence.map((e) => e.type)).toEqual(['check']);
  });

  it('fails when a cited line does not exist', () => {
    const invalid = [{ reference: 'auth.ts:99', reason: 'line-out-of-range' as const }];
    const outcome = outcomeOf({ citations: { checked: 2, invalid } });
    expect(outcome.status).toBe('failed');
    expect(outcome.evidence.find((e) => e.type === 'citation')).toMatchObject({
      supportsCompletion: false,
      result: { checked: 2, invalid },
    });
  });

  it.each<[string, Partial<VerifyReport>]>([
    ['a file changed', { changed: [{ path: 'app.ts', kind: 'changed' }] }],
    ['HEAD changed', { headUnchanged: false }],
    [
      'a file changed and no explanation is given',
      {
        changed: [{ path: 'app.ts', kind: 'changed' }],
        citations: null,
      },
    ],
  ])('fails when %s since the record', (_name, report) => {
    expect(outcomeOf(report).status).toBe('failed');
  });

  it.each(['missing', 'unreadable'] as const)(
    'is partially-completed with no baseline (%s)',
    (baseline) => {
      const outcome = outcomeOf({ baseline, headUnchanged: null, citations: null });
      expect(outcome.status).toBe('partially-completed');
      expect(outcome.evidence).toEqual([]);
      expect(outcome.limitations.join(' ')).toContain(baseline);
    },
  );

  it.each(['fix', 'feature'] as const)('records no outcome for a governed route (%s)', (kind) => {
    expect(readonlyOutcome({ ...ROUTE, kind }, PASSING)).toBeNull();
  });

  it('is partially-completed when the profile has no implemented evidence check', () => {
    const outcome = outcomeOf({}, { kind: 'poc', verification: 'smoke' });
    expect(outcome.status).toBe('partially-completed');
    expect(outcome.limitations.join(' ')).toContain('smoke');
  });
});

describe('outcome records', () => {
  let root = '';
  let env: NodeJS.ProcessEnv = {};

  const outcomesDir = (): string =>
    path.join(path.dirname(readonlyBaselinePath(root, env)), 'work-outcomes');
  const recorded = (): Promise<string[]> => fs.readdir(outcomesDir()).catch(() => []);

  /** Rewrites the stored route, as anything able to edit Kit state could. */
  async function storeRoute(route: unknown): Promise<void> {
    const file = readonlyBaselinePath(root, env);
    const baseline = JSON.parse(await fs.readFile(file, 'utf8')) as object;
    await fs.writeFile(file, JSON.stringify({ ...baseline, route }));
  }

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-outcome-'));
    env = {};
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    const identity = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t'];
    for (const args of [
      ['init', '-q'],
      ['add', '.'],
      [...identity, 'commit', '-q', '-m', 'base'],
    ]) {
      execFileSync('git', ['-C', root, ...args]);
    }
    const started = await startReadonly(root, env, { route: ROUTE });
    expect(started.ok).toBe(true);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('writes the outcome under the stored requestId', async () => {
    const report = await verifyAndRecord(root, 'See app.ts:1.', env);
    expect(report.outcome?.status).toBe('completed');
    const text = await fs.readFile(path.join(outcomesDir(), 'work-1.json'), 'utf8');
    expect(WorkOutcomeSchema.parse(JSON.parse(text))).toEqual(report.outcome);
  });

  it('writes nothing when the baseline has no route', async () => {
    await startReadonly(root, env);
    expect((await verifyAndRecord(root, 'See app.ts:1.', env)).outcome).toBeNull();
    expect(await recorded()).toEqual([]);
  });

  it.each(['fix', 'feature'])(
    'writes nothing when the stored kind is governed (%s)',
    async (kind) => {
      await storeRoute({ ...ROUTE, kind });
      const report = await verifyAndRecord(root, 'See app.ts:1.', env);
      expect(report).toMatchObject({ baseline: 'recorded', outcome: null });
      expect(await recorded()).toEqual([]);
    },
  );

  it.each([
    ['a parent traversal', { ...ROUTE, requestId: '../../escape' }],
    ['a dot segment', { ...ROUTE, requestId: '..' }],
    ['an unknown kind', { ...ROUTE, kind: 'explain-all' }],
    ['a route that is not an object', 'work-1'],
  ])('treats a stored route with %s as an unreadable record', async (_name, route) => {
    await storeRoute(route);
    const report = await verifyAndRecord(root, 'See app.ts:1.', env);
    expect(report).toMatchObject({ baseline: 'unreadable', outcome: null });
    expect(await recorded()).toEqual([]);
  });

  it('refuses to write an unsafe requestId or an outcome that is not valid', async () => {
    const outcome = outcomeOf({});
    await expect(recordOutcome(root, { ...outcome, requestId: '../x' }, env)).rejects.toThrow(
      'Invalid request id',
    );
    await expect(recordOutcome(root, { ...outcome, recordedAt: 'today' }, env)).rejects.toThrow();
    expect(await recorded()).toEqual([]);
  });

  it('generates a requestId for an ungoverned route and none for a governed run', async () => {
    const explain = await routeRequest({ text: 'Explain how authentication works.' }, root);
    expect(routeForOutcome(explain)).toEqual({
      ...ROUTE,
      requestId: expect.stringMatching(/^work-\d+$/),
    });
    expect(routeForOutcome({ ...explain, governedRun: 'fix' })).toBeUndefined();
  });

  it('stores no route when a governed kind is secondary', () => {
    const route = {
      kinds: [
        { kind: 'review', confidence: 0.5 },
        { kind: 'fix', confidence: 0.42 },
      ],
      governedRun: null,
      maturity: 'exploratory',
      verification: 'evidence-citations',
    } as unknown as WorkRoute;
    expect(routeForOutcome(route)).toBeUndefined();
  });

  it('stores no route when any kind is not read-only, since its evidence is never checked', async () => {
    const route = await routeRequest(
      { text: 'Explain the auth module and refactor it to simplify it' },
      root,
    );
    expect(route.kinds.map((entry) => entry.kind)).toContain('refactor');
    expect(routeForOutcome(route)).toBeUndefined();
  });

  it('is partially-completed when a recorded path could not be read', async () => {
    const nested = path.join(root, 'vendor');
    await fs.mkdir(nested);
    execFileSync('git', ['-C', nested, 'init', '-q']);
    await fs.writeFile(path.join(nested, 'lib.ts'), 'export const y = 1;\n');
    await startReadonly(root, env, { route: ROUTE });
    const report = await verifyAndRecord(root, 'See app.ts:1.', env);
    expect(report.outcome?.status).toBe('partially-completed');
    expect(report.outcome?.limitations.join(' ')).toContain('vendor');
    expect(report.outcome?.evidence[0]?.supportsCompletion).toBe(false);
  });
});
