// packages/contracts/src/work/index.test.ts
import { describe, expect, it } from 'vitest';
import * as root from '../index.js';
import { WORK_KINDS, WorkRequestSchema, WorkRouteSchema, type WorkRoute } from './index.js';

const route: WorkRoute = {
  schemaVersion: 1,
  kinds: [{ kind: 'explain', confidence: 0.8, signals: ['text:"how does"'] }],
  maturity: 'exploratory',
  verification: 'evidence-citations',
  governedRun: null,
  startingPoint: { isRepo: true, branch: 'main', dirty: false, activeRuns: [] },
  stacks: ['ruby-rails'],
  capabilities: [
    {
      id: 'agentic-rails-pack/rails-authentication',
      source: 'skill-pack',
      kind: 'skill',
      reason: 'stack ruby-rails; trigger "authentication"',
      available: true,
    },
  ],
  posture: { strictness: 'advisory', ceiling: 'R0', hardDenies: ['secrets'], advisories: [] },
  recipe: ['Read before writing.'],
  limitations: [],
};

describe('WorkRoute contract (ADR-0052)', () => {
  it('accepts a complete route', () => {
    expect(WorkRouteSchema.parse(route)).toEqual(route);
  });

  it('refuses an empty kind list, an unknown kind and an unknown key', () => {
    expect(WorkRouteSchema.safeParse({ ...route, kinds: [] }).success).toBe(false);
    expect(
      WorkRouteSchema.safeParse({ ...route, kinds: [{ kind: 'vibe', confidence: 1, signals: [] }] })
        .success,
    ).toBe(false);
    expect(WorkRouteSchema.safeParse({ ...route, authorizes: true }).success).toBe(false);
  });

  it('only feature and fix name a governed run', () => {
    expect(WorkRouteSchema.safeParse({ ...route, governedRun: 'refactor' }).success).toBe(false);
  });

  it('covers non-feature work and is exported from the root', () => {
    for (const kind of ['explore', 'spike', 'poc', 'refactor', 'upgrade', 'incident'] as const) {
      expect(WORK_KINDS).toContain(kind);
    }
    expect(root.WorkRouteSchema).toBe(WorkRouteSchema);
  });
});

describe('WorkRequest autonomy ceiling (Q1)', () => {
  const minimal = {
    schemaVersion: 1 as const,
    id: 'req-1',
    text: 'x',
    recordedAt: new Date().toISOString(),
  };

  it('accepts R0-R3 as autonomyCeiling', () => {
    for (const band of ['R0', 'R1', 'R2', 'R3'] as const) {
      const result = WorkRequestSchema.safeParse({
        ...minimal,
        constraints: { autonomyCeiling: band },
      });
      expect(result.success).toBe(true);
    }
  });

  it('rejects R4 and A2 as autonomyCeiling', () => {
    for (const bad of ['R4', 'A2']) {
      const result = WorkRequestSchema.safeParse({
        ...minimal,
        constraints: { autonomyCeiling: bad },
      });
      expect(result.success).toBe(false);
    }
  });

  it('defaults to no cap when constraints omitted', () => {
    const result = WorkRequestSchema.safeParse(minimal);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.constraints.autonomyCeiling).toBeUndefined();
    }
  });
});
