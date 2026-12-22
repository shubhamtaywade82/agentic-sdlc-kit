// packages/core/src/work/work-plan.test.ts

import { describe, expect, it } from 'vitest';
import { buildWorkPlan } from './work-plan.js';
import type { WorkTask, WorkIntent, WorkContext } from '@agentic-sdlc-kit/contracts';

describe('buildWorkPlan', () => {
  const baseIntent: WorkIntent = {
    schemaVersion: 1,
    primary: { kind: 'feature', confidence: 0.9, signals: [] },
    secondary: [],
    confidence: 0.9,
    explanation: 'test',
    autonomyCeiling: 'A2',
    riskCeiling: 'R1',
  };

  const baseContext: WorkContext = {
    schemaVersion: 1,
    requestId: 'req-001',
    repositories: [{ name: 'app', path: '/app', branch: 'main', headSha: 'abc', dirty: false, activeRuns: [], treeFingerprint: 'fp', stacks: [], conventions: [] }],
    existingArtifacts: [],
    projectStandards: [],
    architectureContext: [],
    relevantMemory: [],
    selectedCapabilities: [],
    currentProgress: { status: 'ready', tasksCompleted: 0, tasksTotal: 0 },
    limitations: [],
    updatedAt: new Date().toISOString(),
  };

  it('builds a plan with tasks', () => {
    const tasks: WorkTask[] = [
      { id: 'task-1', description: 'Add feature', kind: 'feature', acceptanceCriteria: ['works'], dependencies: [], likelyFiles: ['src/feature.ts'], estimatedScope: 'm', risk: 'low', verification: { command: ['npm test'], expectedStatus: 'passed' }, requiresApproval: false, status: 'pending' },
    ];

    const plan = buildWorkPlan({
      requestId: 'req-001',
      intent: baseIntent,
      context: baseContext,
      tasks,
    });

    expect(plan.requestId).toBe('req-001');
    expect(plan.tasks).toHaveLength(1);
    expect(plan.tasks[0].id).toBe('task-1');
    expect(plan.riskCeiling).toBe('R1');
  });

  it('defaults verification to evidence-citations', () => {
    const plan = buildWorkPlan({
      requestId: 'req-002',
      intent: baseIntent,
      context: baseContext,
      tasks: [],
    });

    expect(plan.verification.profile).toBe('evidence-citations');
    expect(plan.verification.gateMode).toBe('warn');
  });

  it('accepts edges and vertical slices', () => {
    const plan = buildWorkPlan({
      requestId: 'req-003',
      intent: baseIntent,
      context: baseContext,
      tasks: [],
      edges: [{ from: 'task-1', to: 'task-2', type: 'blocks' }],
      verticalSlices: [['task-1'], ['task-2']],
    });

    expect(plan.edges).toHaveLength(1);
    expect(plan.verticalSlices).toHaveLength(2);
  });
});
