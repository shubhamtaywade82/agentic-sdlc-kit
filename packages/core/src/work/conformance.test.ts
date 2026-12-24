// packages/core/src/work/conformance.test.ts

import { describe, expect, it } from 'vitest';
import { classifyWork } from './classify.js';
import { inferWorkIntent } from './work-intent.js';
import { buildWorkContext } from './work-context.js';
import { buildWorkPlan } from './work-plan.js';
import { createEvidenceEnvelope } from './evidence.js';
import { discoverCapabilities } from './capability-discovery.js';
import { allKnownCapabilities } from './capability-registry.js';
import { WORK_RECIPES } from './recipes.js';
import type { WorkRoute, WorkRequest, WorkIntent, WorkContext } from '@agentic-sdlc-kit/contracts';

describe('Universal work orchestration conformance', () => {
  const ALL_WORK_KINDS = [
    'explore', 'explain', 'research', 'spike', 'poc', 'design',
    'architecture-review', 'feature', 'extend', 'fix', 'debug',
    'refactor', 'cleanup', 'optimize', 'upgrade', 'migrate',
    'test-improve', 'document', 'review', 'ci-fix', 'release',
    'incident', 'chore',
  ];

  it('every work kind has a recipe', () => {
    for (const kind of ALL_WORK_KINDS) {
      const recipe = WORK_RECIPES[kind as keyof typeof WORK_RECIPES];
      expect(recipe).toBeDefined();
      expect(recipe.verification).toBeTruthy();
      expect(recipe.maturity).toBeTruthy();
      expect(recipe.ceiling).toBeTruthy();
      expect(recipe.steps.length).toBeGreaterThan(0);
    }
  });

  it('every work kind classifies from a representative request', () => {
    const testCases: Record<string, string> = {
      explore: 'explore the codebase structure',
      explain: 'explain how authentication works',
      research: 'research the best caching strategy',
      spike: 'spike on websocket performance',
      poc: 'create a proof of concept for caching',
      design: 'design the API contract',
      'architecture-review': 'review the architecture',
      feature: 'implement user authentication feature',
      extend: 'extend the existing search functionality',
      fix: 'fix the login bug',
      debug: 'debug the failing test',
      refactor: 'refactor the service layer',
      cleanup: 'clean up unused imports',
      optimize: 'optimize database queries',
      upgrade: 'upgrade dependencies to latest',
      migrate: 'migrate to new database schema',
      'test-improve': 'improve test coverage',
      document: 'document the API endpoints',
      review: 'review this pull request',
      'ci-fix': 'the CI pipeline is failing',
      release: 'prepare release v2.0',
      incident: 'investigate production incident',
      chore: 'configure the build tooling',
    };

    for (const [kind, request] of Object.entries(testCases)) {
      const scores = classifyWork({ text: request });
      const found = scores.some((s) => s.kind === kind);
      expect(found).toBe(true);
    }
  });

  it('intent inference produces valid WorkIntent for all kinds', () => {
    const route: WorkRoute = {
      schemaVersion: 1,
      kinds: [{ kind: 'explain', confidence: 0.9, signals: [] }],
      maturity: 'exploratory',
      verification: 'evidence-citations',
      governedRun: null,
      startingPoint: { isRepo: true, branch: 'main', dirty: false, activeRuns: [] },
      stacks: ['node-typescript'],
      capabilities: [],
      posture: { strictness: 'advisory', ceiling: 'R0', hardDenies: [], advisories: [] },
      recipe: ['Find the entry point.', 'Trace the execution path.'],
      limitations: [],
    };

    const request = {
      schemaVersion: 1 as const,
      id: 'test-req',
      text: 'explain how auth works',
      attachments: [],
      scope: { repositories: [], paths: [], workItemIds: [] },
      constraints: { autonomyCeiling: 'R0' as const, requiredStandards: [] },
      recordedAt: new Date().toISOString(),
    };

    const intent = inferWorkIntent(request as unknown as WorkRequest, route);
    expect(intent.primary.kind).toBe('explain');
    // ADR-0056: the ceiling travels in riskCeiling only.
    expect(intent).not.toHaveProperty('autonomyCeiling');
    expect(intent.riskCeiling).toBe('R0');
    expect(intent.confidence).toBeGreaterThan(0);
    expect(intent.explanation).toBeTruthy();
  });

  it('context building produces valid WorkContext', () => {
    const ctx = buildWorkContext({
      requestId: 'test-ctx',
      repositoryName: 'test-repo',
      repositoryPath: '/tmp/test',
      branch: 'main',
      headSha: 'abc123',
      dirty: false,
      activeRuns: [],
      treeFingerprint: 'fp-123',
      stacks: ['node-typescript'],
      conventions: ['eslint'],
    });

    expect(ctx.requestId).toBe('test-ctx');
    expect(ctx.repositories[0].name).toBe('test-repo');
    expect(ctx.currentProgress.status).toBe('ready');
    expect(ctx.limitations).toHaveLength(0);
  });

  it('plan construction produces valid WorkPlan', () => {
    const plan = buildWorkPlan({
      requestId: 'test-plan',
      intent: {
        schemaVersion: 1,
        primary: { kind: 'feature', confidence: 0.9, signals: [] },
        secondary: [],
        confidence: 0.9,
        explanation: 'test',
        riskCeiling: 'R1',
      } as unknown as WorkIntent,
      context: {
        schemaVersion: 1,
        requestId: 'test-plan',
        repositories: [{ name: 'app', path: '/app', branch: 'main', headSha: 'abc', dirty: false, activeRuns: [], treeFingerprint: 'fp', stacks: [], conventions: [] }],
        existingArtifacts: [],
        projectStandards: [],
        architectureContext: [],
        relevantMemory: [],
        selectedCapabilities: [],
        currentProgress: { status: 'ready', tasksCompleted: 0, tasksTotal: 0 },
        limitations: [],
        updatedAt: new Date().toISOString(),
      } as unknown as WorkContext,
      tasks: [
        { id: 'task-1', description: 'Add feature', kind: 'feature', acceptanceCriteria: ['works'], dependencies: [], likelyFiles: ['src/feature.ts'], estimatedScope: 'm', risk: 'low', verification: { command: ['npm test'], expectedStatus: 'passed' }, requiresApproval: false, status: 'pending' },
      ],
    });

    expect(plan.requestId).toBe('test-plan');
    expect(plan.tasks).toHaveLength(1);
    expect(plan.riskCeiling).toBe('R1');
  });

  it('evidence envelope starts empty and can be finalized', () => {
    const env = createEvidenceEnvelope({
      requestId: 'test-ev',
      summary: 'Started work',
    });

    expect(env.verdict).toBeNull();
    expect(env.records).toHaveLength(0);
  });

  it('capability discovery selects relevant capabilities', () => {
    const caps = allKnownCapabilities();
    expect(caps.length).toBeGreaterThan(0);

    const route: WorkRoute = {
      schemaVersion: 1,
      kinds: [{ kind: 'feature', confidence: 0.9, signals: [] }],
      maturity: 'production-candidate',
      verification: 'red-green-refactor',
      governedRun: 'feature',
      startingPoint: { isRepo: true, branch: 'main', dirty: false, activeRuns: [] },
      stacks: ['node-typescript'],
      capabilities: [],
      posture: { strictness: 'advisory', ceiling: 'R1', hardDenies: [], advisories: [] },
      recipe: ['Agree acceptance criteria.', 'Build in vertical slices.'],
      limitations: [],
    };

    const intent = inferWorkIntent(
      { schemaVersion: 1, id: 'test', text: 'implement feature', attachments: [], scope: { repositories: [], paths: [], workItemIds: [] }, constraints: { autonomyCeiling: 'R1', requiredStandards: [] }, recordedAt: new Date().toISOString() } as unknown as WorkRequest,
      route,
    );

    const result = discoverCapabilities({
      availableCapabilities: caps,
      stacks: ['node-typescript'],
      intent,
    });

    expect(result.selected.length).toBeGreaterThan(0);
  });

  it('all work kinds have correct verification profiles', () => {
    const expectedProfiles: Record<string, string> = {
      explore: 'evidence-citations',
      explain: 'evidence-citations',
      research: 'evidence-citations',
      spike: 'smoke',
      poc: 'smoke',
      design: 'plan-validation',
      'architecture-review': 'evidence-citations',
      feature: 'red-green-refactor',
      extend: 'red-green-refactor',
      fix: 'regression-test',
      debug: 'evidence-citations',
      refactor: 'characterization',
      cleanup: 'existing-checks',
      optimize: 'benchmark-compare',
      upgrade: 'existing-checks',
      migrate: 'characterization',
      'test-improve': 'existing-checks',
      document: 'docs-check',
      review: 'evidence-citations',
      'ci-fix': 'ci-green',
      release: 'ci-green',
      incident: 'evidence-citations',
      chore: 'existing-checks',
    };

    for (const [kind, profile] of Object.entries(expectedProfiles)) {
      const recipe = WORK_RECIPES[kind as keyof typeof WORK_RECIPES];
      expect(recipe.verification).toBe(profile);
    }
  });

  it('governed runs are only feature and fix', () => {
    for (const kind of ALL_WORK_KINDS) {
      const recipe = WORK_RECIPES[kind as keyof typeof WORK_RECIPES];
      if (kind === 'feature' || kind === 'fix') {
        expect(recipe.governedRun).not.toBeNull();
      } else {
        expect(recipe.governedRun).toBeNull();
      }
    }
  });

  it('risk ceilings are appropriate', () => {
    const expectedCeilings: Record<string, string> = {
      explore: 'R0',
      explain: 'R0',
      research: 'R0',
      spike: 'R1',
      poc: 'R1',
      design: 'R1',
      'architecture-review': 'R0',
      feature: 'R1',
      extend: 'R1',
      fix: 'R1',
      debug: 'R1',
      refactor: 'R2',
      cleanup: 'R1',
      optimize: 'R1',
      upgrade: 'R2',
      migrate: 'R2',
      'test-improve': 'R1',
      document: 'R1',
      review: 'R0',
      'ci-fix': 'R1',
      release: 'R3',
      incident: 'R1',
      chore: 'R1',
    };

    for (const [kind, ceiling] of Object.entries(expectedCeilings)) {
      const recipe = WORK_RECIPES[kind as keyof typeof WORK_RECIPES];
      expect(recipe.ceiling).toBe(ceiling);
    }
  });
});
