// SPEC T1.1 — an invalid gate is not a pass.

import { describe, expect, it } from 'vitest';
import type {
  ApplicationContext,
  ApplicationStage,
  ApplicationState,
  FeatureSpecification,
  GateId,
  GateResult,
  ImplementationPlan,
  Result,
  VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import { createApplicationState, transition } from './transitions.js';

const TIME = '2026-01-01T00:00:00.000Z';
const now = () => TIME;

function gate(gateId: GateId, overrides: Partial<GateResult> = {}): GateResult {
  return { gateId, verdict: 'PASS', evidence: ['EV-001'], evaluatedAt: TIME, ...overrides };
}

function inProgress(stage: ApplicationStage): ApplicationState {
  return { ...createApplicationState('RUN-001', now), status: 'in_progress', stage };
}

const SPEC: FeatureSpecification = {
  id: 'FEATURE-001',
  title: 'x',
  overview: 'x',
  problem: 'x',
  scope: { in: [], out: [] },
  actors: [],
  functionalRequirements: [],
  nonFunctionalRequirements: [],
  acceptanceCriteria: [],
  edgeCases: [],
  dependencies: [],
  risks: [],
  openQuestions: [],
};

const PLAN: ImplementationPlan = {
  featureId: 'FEATURE-001',
  tasks: [],
  edges: [],
  verticalSlices: [],
};

const REPORT: VerificationReport = {
  schemaVersion: 1,
  runId: 'RUN-001',
  status: 'passed',
  checks: [{ id: 'tests', status: 'passed' }],
};

const CONTEXT: Partial<Record<ApplicationStage, ApplicationContext>> = {
  intake: {
    taskContract: {
      schemaVersion: 1,
      id: 'NEM-intake-contract',
      type: 'FEATURE',
      title: 'Intake contract',
      objective: 'The workflow enters with a contract',
      acceptance_criteria: ['the contract validates'],
      constraints: [],
      non_goals: [],
      autonomy: {
        implementation: 'allowed',
        local_tests: 'allowed',
        git_commit: 'policy_controlled',
        git_push: 'approval_required',
        deployment: 'forbidden',
      },
      autonomy_ceiling: 'R2',
      relevant_paths: [],
      amendments: [],
    },
    openDecisions: [],
  },
  discovery: { brief: 'brief', openDecisions: [] },
  requirements: { brief: 'brief', openDecisions: [] },
  architecture: { brief: 'brief', specification: SPEC, openDecisions: [] },
  planning: { specification: SPEC, architectureDecisionIds: ['ADR-001'], openDecisions: [] },
  scaffolding: { plan: PLAN, openDecisions: [] },
  implementation: { plan: PLAN, scaffoldedFilePaths: ['src/a.ts'], openDecisions: [] },
  verification: { plan: PLAN, openDecisions: [] },
  review: { verificationReports: [REPORT], openDecisions: [] },
  release: {
    verificationReports: [REPORT],
    reviewReportPath: 'docs/reviews/run.md',
    openDecisions: [],
  },
};

function expectBlocked(
  result: Result<ApplicationState>,
  stage: ApplicationStage,
  gateIds: readonly GateId[],
): void {
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.status).toBe('blocked');
  expect(result.value.stage).toBe(stage);
  expect(result.value.blockedGateIds).toEqual(gateIds);
}

function advance(
  stage: ApplicationStage,
  gates: readonly GateResult[],
  context: ApplicationContext | undefined = CONTEXT[stage],
): Result<ApplicationState> {
  const target = context === undefined ? undefined : context;
  return transition(inProgress(stage), 'advance', { now, gates, context: target });
}

describe('SPEC T1.1 — invalid gates', () => {
  it('blocks start when the task contract is invalid (G-INTAKE predicate)', () => {
    const contract = CONTEXT.intake?.taskContract;
    expect(contract).toBeDefined();
    if (!contract) return;
    const invalid = { ...contract, id: 'TASK-1' } as typeof contract;
    const result = transition(createApplicationState('RUN-001', now), 'start', {
      now,
      gates: [gate('G-PREFLIGHT')],
      context: { taskContract: invalid, openDecisions: [] },
    });
    expectBlocked(result, 'intake', ['G-PREFLIGHT']);
    if (result.ok) {
      expect(result.value.blockedReason).toContain('task contract');
    }
  });

  it('starts when the gate passes and the contract validates', () => {
    const result = transition(createApplicationState('RUN-001', now), 'start', {
      now,
      gates: [gate('G-PREFLIGHT')],
      context: CONTEXT.intake,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe('in_progress');
      expect(result.value.stage).toBe('intake');
    }
  });

  it('blocks when the supplied gate is for a different transition', () => {
    expectBlocked(advance('intake', [gate('G-DISCOVERY')]), 'intake', ['G-INTAKE']);
  });

  it('blocks when the gate verdict is BLOCKED', () => {
    expectBlocked(
      advance('intake', [gate('G-INTAKE', { verdict: 'BLOCKED' })]),
      'intake',
      ['G-INTAKE'],
    );
  });

  it('blocks a PASS with no evidence', () => {
    expectBlocked(advance('intake', [gate('G-INTAKE', { evidence: [] })]), 'intake', ['G-INTAKE']);
  });

  it('blocks a gate with an unparseable evaluation time', () => {
    expectBlocked(
      advance('intake', [gate('G-INTAKE', { evaluatedAt: 'not-a-date' })]),
      'intake',
      ['G-INTAKE'],
    );
  });

  it('advances only when the gate and the target-stage context both hold', () => {
    const result = advance('intake', [gate('G-INTAKE')], CONTEXT.discovery);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe('in_progress');
      expect(result.value.stage).toBe('discovery');
      expect(result.value.blockedGateIds).toBeUndefined();
    }
  });

  it('blocks when the gate passes but the target-stage context is incomplete', () => {
    const result = advance('intake', [gate('G-INTAKE')], { openDecisions: [] });
    expectBlocked(result, 'intake', ['G-INTAKE']);
    if (result.ok) expect(result.value.blockedReason).toContain('brief');
  });

  it('requires both G-PLAN and G-APPROVAL to leave planning', () => {
    expectBlocked(
      advance('planning', [gate('G-PLAN')], CONTEXT.scaffolding),
      'planning',
      ['G-PLAN', 'G-APPROVAL'],
    );

    const result = advance(
      'planning',
      [gate('G-PLAN'), gate('G-APPROVAL')],
      CONTEXT.scaffolding,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.stage).toBe('scaffolding');
  });

  it('requires G-RELEASE to complete the workflow', () => {
    const result = transition(inProgress('release'), 'complete', {
      now,
      context: CONTEXT.release,
    });
    expectBlocked(result, 'release', ['G-RELEASE']);
  });

  it('completes only with G-RELEASE and release context', () => {
    const result = transition(inProgress('release'), 'complete', {
      now,
      gates: [gate('G-RELEASE')],
      context: CONTEXT.release,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe('completed');
  });

  it('requires G-SPEC to revise to an earlier stage', () => {
    const result = transition(inProgress('architecture'), 'revise', {
      now,
      reviseTo: 'requirements',
      context: CONTEXT.requirements,
    });
    expectBlocked(result, 'architecture', ['G-SPEC']);
  });

  it('revises when G-SPEC and the target context hold', () => {
    const result = transition(inProgress('architecture'), 'revise', {
      now,
      reviseTo: 'requirements',
      gates: [gate('G-SPEC')],
      context: CONTEXT.requirements,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.stage).toBe('requirements');
  });
});
