// packages/core/src/work/work-intent.test.ts

import { describe, expect, it } from 'vitest';
import { inferWorkIntent } from './work-intent.js';
import type { WorkRequest, WorkRoute } from '@agentic-sdlc-kit/contracts';

describe('inferWorkIntent', () => {
  const baseRoute: WorkRoute = {
    schemaVersion: 1,
    kinds: [
      { kind: 'explain', confidence: 0.9, signals: ['text:"how does"'] },
      { kind: 'explore', confidence: 0.4, signals: ['text:"how does"'] },
    ],
    maturity: 'exploratory',
    verification: 'evidence-citations',
    governedRun: null,
    startingPoint: { isRepo: true, branch: 'main', dirty: false, activeRuns: [] },
    stacks: ['ruby-rails'],
    capabilities: [
      { id: 'agentic-rails-pack/rails-authentication', source: 'skill-pack', kind: 'skill', reason: 'stack ruby-rails', available: true },
    ],
    posture: { strictness: 'advisory', ceiling: 'R0', hardDenies: ['secrets'], advisories: [] },
    recipe: ['Find the entry point.', 'Trace the execution path.'],
    limitations: [],
  };

  it('infers primary intent from the first route kind', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-001',
      text: 'How does authentication work?',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: { requiredStandards: [] },
      recordedAt: new Date().toISOString(),
    };

    const intent = inferWorkIntent(request, baseRoute);

    expect(intent.primary.kind).toBe('explain');
    expect(intent.primary.confidence).toBe(0.9);
    expect(intent.secondary).toHaveLength(1);
    expect(intent.secondary[0].kind).toBe('explore');
    expect(intent).not.toHaveProperty('autonomyCeiling');
    expect(intent.riskCeiling).toBe('R0');
    expect(intent.desiredMaturity).toBe('exploratory');
    expect(intent.explanation).toContain('explain');
  });

  it('a cap lowers the route risk ceiling', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-002',
      text: 'Refactor the service layer',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: { autonomyCeiling: 'R0', requiredStandards: [] },
      recordedAt: new Date().toISOString(),
    };

    const route = { ...baseRoute, kinds: [{ kind: 'refactor' as const, confidence: 0.8, signals: [] }], maturity: 'production-candidate' as const, posture: { ...baseRoute.posture, ceiling: 'R2' as const } };
    const intent = inferWorkIntent(request, route);

    expect(intent.riskCeiling).toBe('R0');
  });

  it('a cap never raises the route risk ceiling', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-002b',
      text: 'Refactor the service layer',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: { autonomyCeiling: 'R3', requiredStandards: [] },
      recordedAt: new Date().toISOString(),
    };

    const route = { ...baseRoute, kinds: [{ kind: 'refactor' as const, confidence: 0.8, signals: [] }], maturity: 'production-candidate' as const, posture: { ...baseRoute.posture, ceiling: 'R1' as const } };
    const intent = inferWorkIntent(request, route);

    expect(intent.riskCeiling).toBe('R1');
  });

  it('no cap keeps the route risk ceiling', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-002c',
      text: 'Refactor the service layer',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: { requiredStandards: [] },
      recordedAt: new Date().toISOString(),
    };

    const route = { ...baseRoute, kinds: [{ kind: 'refactor' as const, confidence: 0.8, signals: [] }], maturity: 'production-candidate' as const, posture: { ...baseRoute.posture, ceiling: 'R2' as const } };
    const intent = inferWorkIntent(request, route);

    expect(intent.riskCeiling).toBe('R2');
    expect(intent.desiredMaturity).toBe('production-candidate');
  });

  it('computes average confidence', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-003',
      text: 'How does auth work?',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: {},
      recordedAt: new Date().toISOString(),
    };

    const intent = inferWorkIntent(request, baseRoute);
    // (0.9 + 0.4) / 2 = 0.65
    expect(intent.confidence).toBeCloseTo(0.65, 5);
  });

  it('throws when route has no kinds', () => {
    const request: WorkRequest = {
      schemaVersion: 1,
      id: 'req-004',
      text: 'test',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: {},
      recordedAt: new Date().toISOString(),
    };

    const emptyRoute = { ...baseRoute, kinds: [] };
    expect(() => inferWorkIntent(request, emptyRoute as WorkRoute)).toThrow();
  });
});
