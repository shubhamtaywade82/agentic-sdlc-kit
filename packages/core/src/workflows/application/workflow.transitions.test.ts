// SPEC §6.2 — transition-table legality, consolidated.
//
// Every mapped row works; every illegal transition is impossible. The
// stage→state mapping is cross-checked against §6.1 so the state-model
// record cannot drift from the code.

import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STAGE_STATE_IDS,
  STAGE_ORDER,
  type ApplicationContext,
  type ApplicationStage,
  type ApplicationState,
  type GateId,
  type GateResult,
} from '@agentic-sdlc-kit/contracts';
import { createApplicationState, isTerminal, transition } from './transitions.js';

const TIME = '2026-01-01T00:00:00.000Z';
const now = () => TIME;

function gate(gateId: GateId): GateResult {
  return { gateId, verdict: 'PASS', evidence: ['EV-001'], evaluatedAt: TIME };
}

const CONTRACT = {
  schemaVersion: 1,
  id: 'NEM-table-legality',
  type: 'FEATURE',
  title: 'Table legality',
  objective: 'Only table-legal transitions exist',
  acceptance_criteria: ['illegal transitions are impossible'],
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
};

const SPEC = {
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
} as const;

const PLAN = {
  featureId: 'FEATURE-001',
  tasks: [],
  edges: [],
  verticalSlices: [],
} as const;

const REPORT = {
  schemaVersion: 1,
  runId: 'RUN-001',
  status: 'passed',
  checks: [{ id: 'tests', status: 'passed' }],
} as const;

const CONTEXTS: Record<ApplicationStage, ApplicationContext> = {
  intake: { taskContract: CONTRACT, openDecisions: [] },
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

const ADVANCE_GATES: Record<ApplicationStage, readonly GateId[]> = {
  intake: ['G-INTAKE'],
  discovery: ['G-DISCOVERY'],
  requirements: ['G-SPEC'],
  architecture: ['G-SPEC'],
  planning: ['G-PLAN', 'G-APPROVAL'],
  scaffolding: [],
  implementation: ['G-EXEC'],
  verification: ['G-VERIFY'],
  review: ['G-REVIEW', 'G-INTEGRATION'],
  release: [],
};

function inProgress(stage: ApplicationStage): ApplicationState {
  return { ...createApplicationState('RUN-001', now), status: 'in_progress', stage };
}

describe('stage → state mapping (§6.1)', () => {
  it('covers every workflow state through ST-11 on the stage map', () => {
    const covered = new Set(STAGE_ORDER.flatMap((s) => APPLICATION_STAGE_STATE_IDS[s]));
    for (const id of [
      'ST-01', 'ST-02', 'ST-03', 'ST-04', 'ST-05',
      'ST-06', 'ST-07', 'ST-08', 'ST-09', 'ST-10', 'ST-11',
    ]) {
      expect(covered.has(id)).toBe(true);
    }
  });

  it('maps the foldings the state-model record documents', () => {
    expect(APPLICATION_STAGE_STATE_IDS.intake).toEqual(['ST-01']);
    expect(APPLICATION_STAGE_STATE_IDS.planning).toContain('ST-05');
    expect(APPLICATION_STAGE_STATE_IDS.review).toContain('ST-09');
    expect(APPLICATION_STAGE_STATE_IDS.release).toContain('ST-10');
    expect(APPLICATION_STAGE_STATE_IDS.release).toContain('ST-11');
  });
});

describe('table-legality (§6.2)', () => {
  it('entry is start, gated by G-PREFLIGHT, landing at intake', () => {
    const r = transition(createApplicationState('RUN-001', now), 'start', {
      now,
      gates: [gate('G-PREFLIGHT')],
      context: CONTEXTS.intake,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.status).toBe('in_progress');
      expect(r.value.stage).toBe('intake');
    }
  });

  it('every forward row advances with its gate and context', () => {
    let s = inProgress('intake');
    for (const stage of STAGE_ORDER.slice(1)) {
      const r = transition(s, 'advance', {
        now,
        gates: ADVANCE_GATES[s.stage].map(gate),
        context: CONTEXTS[stage],
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.stage).toBe(stage);
      expect(r.value.status).toBe('in_progress');
      s = { ...r.value, status: 'in_progress' };
    }
  });

  it('a missing gate blocks on the same stage with the gate recorded', () => {
    const r = transition(inProgress('planning'), 'advance', {
      now,
      context: CONTEXTS.scaffolding,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('blocked');
    expect(r.value.stage).toBe('planning');
    expect(r.value.blockedGateIds).toEqual(ADVANCE_GATES.planning);
  });

  it('resume re-evaluates the same gate and never skips the stage', () => {
    const blocked = transition(inProgress('verification'), 'advance', {
      now,
      context: CONTEXTS.review,
    });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    const resumed = transition(blocked.value, 'resume', {
      now,
      gates: ADVANCE_GATES.verification.map(gate),
      context: CONTEXTS.verification,
    });
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.value.status).toBe('in_progress');
    expect(resumed.value.stage).toBe('verification');
  });

  it('complete is only legal from release', () => {
    const bad = transition(inProgress('verification'), 'complete', {
      now,
      gates: [gate('G-RELEASE')],
      context: CONTEXTS.release,
    });
    expect(bad.ok).toBe(false);

    const good = transition(inProgress('release'), 'complete', {
      now,
      gates: [gate('G-RELEASE')],
      context: CONTEXTS.release,
    });
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.value.status).toBe('completed');
  });

  it('advance from the last stage is impossible', () => {
    const r = transition(inProgress('release'), 'advance', {
      now,
      gates: [],
      context: CONTEXTS.release,
    });
    expect(r.ok).toBe(false);
  });

  it('revise is backwards-only', () => {
    const backwards = transition(inProgress('planning'), 'revise', {
      now,
      reviseTo: 'requirements',
      gates: [gate('G-SPEC')],
      context: CONTEXTS.requirements,
    });
    expect(backwards.ok).toBe(true);

    const forwards = transition(inProgress('intake'), 'revise', {
      now,
      reviseTo: 'architecture',
      gates: [gate('G-SPEC')],
      context: CONTEXTS.architecture,
    });
    expect(forwards.ok).toBe(false);

    const same = transition(inProgress('architecture'), 'revise', {
      now,
      reviseTo: 'architecture',
      gates: [gate('G-SPEC')],
      context: CONTEXTS.architecture,
    });
    expect(same.ok).toBe(false);
  });

  it('terminal statuses accept no transitions', () => {
    for (const status of ['completed', 'failed'] as const) {
      const s = { ...createApplicationState('RUN-001', now), status, stage: 'release' } as const;
      for (const t of ['start', 'advance', 'block', 'resume', 'complete', 'fail', 'revise'] as const) {
        expect(transition(s, t, { now }).ok).toBe(false);
      }
    }
    expect(isTerminal('completed')).toBe(true);
    expect(isTerminal('failed')).toBe(true);
  });

  it('fail is always available from in_progress and is terminal', () => {
    const r = transition(inProgress('implementation'), 'fail', { now });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.status).toBe('failed');
      expect(r.value.stage).toBe('implementation');
    }
  });
});
