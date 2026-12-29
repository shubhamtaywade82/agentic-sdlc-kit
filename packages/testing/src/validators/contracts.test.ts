// packages/testing/src/validators/contracts.test.ts
import { describe, expect, it } from 'vitest';
import {
  validateImplementationPlan,
  validateMeasuredRoutingObservation,
  validatePolicyDecision,
  validateProjectProfile,
  validateRepositoryScan,
  validateVerificationReport,
  validateWorkflowState,
  validateRoutingChoice,
  validateRoutingSettings,
  validateWorkOutcome,
} from './contracts.js';
import {
  invalidEmptyStack,
  invalidMissingSchemaVersion,
  invalidMixedCaseStack,
  invalidShellStringCommand,
  validProfile,
} from '../fixtures/project-profile.js';
import { nodeFullstackScan } from '../fixtures/repository-scan.js';

describe('validateProjectProfile round-trip', () => {
  it('round-trips a valid profile', () => {
    const p = validateProjectProfile(validProfile);
    expect(p.name).toBe(validProfile.name);
  });
  it('rejects the shell-string-command fixture', () => {
    expect(() => validateProjectProfile(invalidShellStringCommand)).toThrow();
  });
  it('rejects the missing-schemaVersion fixture', () => {
    expect(() => validateProjectProfile(invalidMissingSchemaVersion)).toThrow();
  });
  it('rejects the empty-stack fixture', () => {
    expect(() => validateProjectProfile(invalidEmptyStack)).toThrow();
  });
  it('rejects the mixed-case-stack fixture', () => {
    expect(() => validateProjectProfile(invalidMixedCaseStack)).toThrow();
  });
});

describe('validateRepositoryScan round-trip', () => {
  it('round-trips a valid scan', () => {
    const s = validateRepositoryScan(nodeFullstackScan);
    expect(s.detectedStacks).toEqual(nodeFullstackScan.detectedStacks);
  });
});

describe('validateVerificationReport round-trip', () => {
  it('round-trips a passed report', () => {
    const r = validateVerificationReport({
      schemaVersion: 1,
      runId: 'RUN-001',
      status: 'passed',
      checks: [{ id: 'architecture', status: 'passed' }],
    });
    expect(r.status).toBe('passed');
  });
});

describe('validateWorkflowState round-trip', () => {
  it('round-trips a pending state', () => {
    const s = validateWorkflowState({
      runId: 'RUN-001',
      mode: 'feature',
      status: 'pending',
      taskHistory: [],
    });
    expect(s.status).toBe('pending');
  });
});

describe('validateImplementationPlan round-trip', () => {
  it('round-trips a minimal plan', () => {
    const p = validateImplementationPlan({
      featureId: 'FEATURE-001',
      tasks: [
        {
          id: 'TASK-001',
          description: 'do thing',
          acceptanceCriteria: ['it works'],
          verification: { command: ['pnpm', 'test'], expectedStatus: 'passed' },
          dependencies: [],
          likelyFiles: ['src/x.ts'],
          estimatedScope: 's',
          risk: 'low',
        },
      ],
      edges: [],
      verticalSlices: [['TASK-001']],
    });
    expect(p.tasks.length).toBe(1);
  });
});

describe('validateMeasuredRoutingObservation round-trip (#48)', () => {
  const sample = {
    schemaVersion: 1,
    id: 'run-001',
    occurredAt: '2026-12-20T10:00:00.000Z',
    taskType: 'feature',
    model: 'sonnet',
    effort: 'medium',
    verdict: 'passed',
    tokensIn: 1200,
    tokensOut: 340,
    costUnits: 4.5,
    latencyMs: 8200,
  };
  it('round-trips a valid observation', () => {
    expect(validateMeasuredRoutingObservation(sample).model).toBe('sonnet');
  });
  it('refuses free text: an extra prompt field fails the strict schema', () => {
    expect(() => validateMeasuredRoutingObservation({ ...sample, prompt: 'secret' })).toThrow();
  });
});

describe('validatePolicyDecision round-trip', () => {
  it('round-trips an allow decision', () => {
    const d = validatePolicyDecision({
      action: 'file.delete',
      verdict: 'allow',
      reason: 'ok',
    });
    expect(d.verdict).toBe('allow');
  });
});

describe('validateWorkOutcome round-trip', () => {
  const sample = {
    schemaVersion: 1,
    requestId: 'req-1',
    kind: 'explore',
    status: 'completed',
    maturity: 'exploratory',
    verification: 'evidence-citations',
    evidence: [
      {
        id: 'ev-1',
        type: 'citation',
        subject: 'packages/contracts/src/work/work-context.ts',
        result: 'read-only explanation',
        supportsCompletion: true,
        recordedAt: '2026-12-23T10:00:00.000Z',
      },
    ],
    limitations: [],
    recordedAt: '2026-12-23T10:00:00.000Z',
  };
  it('round-trips a valid outcome', () => {
    expect(validateWorkOutcome(sample).status).toBe('completed');
  });
  it('rejects an invalid status', () => {
    expect(() => validateWorkOutcome({ ...sample, status: 'partially_completed' })).toThrow();
  });
});

describe('validateRoutingChoice round-trip (#48)', () => {
  const suggestion = {
    taskType: 'feature',
    model: 'large-model',
    effort: 'high',
    n: 40,
    successRate: 0.9,
    interval95: { low: 0.8, high: 0.95 },
    medianCostUnits: 3.5,
  };
  it('round-trips a measured decision with its suggestion', () => {
    const c = validateRoutingChoice({
      schemaVersion: 1,
      mode: 'measured',
      model: 'large-model',
      effort: 'high',
      precedence: 'measured',
      reason: 'measured: large-model has the highest lower bound on success',
      suggestion,
    });
    expect(c.model).toBe('large-model');
  });
  it('round-trips a decision that names no model', () => {
    const c = validateRoutingChoice({
      schemaVersion: 1,
      mode: 'suggest-only',
      model: null,
      effort: null,
      precedence: 'no-model',
      reason: 'no policy default is configured',
      suggestion: null,
    });
    expect(c.model).toBeNull();
  });
  it('refuses an unknown key, so no free text can ride along', () => {
    expect(() =>
      validateRoutingChoice({
        schemaVersion: 1,
        mode: 'suggest-only',
        model: null,
        effort: null,
        precedence: 'no-model',
        reason: 'x',
        suggestion: null,
        prompt: 'secret',
      }),
    ).toThrow();
  });
});

describe('validateRoutingSettings round-trip (#48)', () => {
  it('round-trips a measured section', () => {
    const s = validateRoutingSettings({
      mode: 'measured',
      defaultModel: 'default-model',
      defaultEffort: 'medium',
      costCeilingUnits: 10,
      minSamples: 30,
    });
    expect(s.mode).toBe('measured');
  });
  it('refuses a zero cost ceiling and an unknown key', () => {
    expect(() => validateRoutingSettings({ costCeilingUnits: 0 })).toThrow();
    expect(() => validateRoutingSettings({ mode: 'suggest-only', surprise: true })).toThrow();
  });
});
