// packages/core/src/work/evaluation.test.ts

import { describe, expect, it } from 'vitest';
import { evaluateScenario, runEvaluation } from './evaluation.js';
import type { EvaluationScenario } from '@agentic-sdlc-kit/contracts';

describe('evaluateScenario', () => {
  const scenario: EvaluationScenario = {
    id: 'explain-1',
    description: 'Explain a function',
    request: 'explain the auth middleware',
    expectedPrimaryKind: 'explain',
    tags: ['explain'],
  };

  it('returns a result with kind match', async () => {
    const result = await evaluateScenario(scenario, process.cwd());
    expect(result.scenarioId).toBe('explain-1');
    expect(typeof result.kindMatch).toBe('boolean');
    expect(result.actualPrimaryKind).toBeTruthy();
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reports capabilities and limitations', async () => {
    const result = await evaluateScenario(scenario, process.cwd());
    expect(result.capabilitiesSelected).toBeGreaterThanOrEqual(0);
    expect(result.limitationsReported).toBeGreaterThanOrEqual(0);
  });
});

describe('runEvaluation', () => {
  const scenarios: EvaluationScenario[] = [
    {
      id: 'explain-1',
      description: 'Explain a function',
      request: 'explain the auth middleware',
      expectedPrimaryKind: 'explain',
      tags: ['explain'],
    },
    {
      id: 'fix-1',
      description: 'Fix a bug',
      request: 'fix the login error',
      expectedPrimaryKind: 'fix',
      tags: ['fix'],
    },
  ];

  it('computes aggregate metrics', async () => {
    const metrics = await runEvaluation({
      scenarios,
      projectRoot: process.cwd(),
    });

    expect(metrics.schemaVersion).toBe(1);
    expect(metrics.totalScenarios).toBe(2);
    expect(metrics.kindMatchRate).toBeGreaterThanOrEqual(0);
    expect(metrics.kindMatchRate).toBeLessThanOrEqual(1);
    expect(metrics.evaluatedAt).toBeTruthy();
  });
});