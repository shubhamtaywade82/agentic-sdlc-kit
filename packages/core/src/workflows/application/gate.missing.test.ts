// SPEC T1.1 — a missing gate must stop the transition, not be inferred.

import { describe, expect, it } from 'vitest';
import type {
  ApplicationContext,
  ApplicationStage,
  ApplicationState,
  GateId,
  GateResult,
  Result,
} from '@agentic-sdlc-kit/contracts';
import { createApplicationState, transition } from './transitions.js';

const TIME = '2026-01-01T00:00:00.000Z';
const now = () => TIME;

function gate(gateId: GateId): GateResult {
  return { gateId, verdict: 'PASS', evidence: ['EV-001'], evaluatedAt: TIME };
}

function inProgress(stage: ApplicationStage): ApplicationState {
  return { ...createApplicationState('RUN-001', now), status: 'in_progress', stage };
}

const DISCOVERY_CONTEXT: ApplicationContext = { brief: 'brief', openDecisions: [] };

const CONTRACT = {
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
};

const INTAKE_CONTEXT: ApplicationContext = { taskContract: CONTRACT, openDecisions: [] };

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

describe('SPEC T1.1 — missing gates', () => {
  it('blocks start without G-PREFLIGHT', () => {
    const result = transition(createApplicationState('RUN-001', now), 'start', { now });
    expectBlocked(result, 'intake', ['G-PREFLIGHT']);
  });

  it('starts when G-PREFLIGHT passes', () => {
    const result = transition(createApplicationState('RUN-001', now), 'start', {
      now,
      gates: [gate('G-PREFLIGHT')],
      context: INTAKE_CONTEXT,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe('in_progress');
  });

  it('blocks intake → discovery without G-INTAKE and does not move the stage', () => {
    const result = transition(inProgress('intake'), 'advance', {
      now,
      context: DISCOVERY_CONTEXT,
    });
    expectBlocked(result, 'intake', ['G-INTAKE']);
  });

  it('blocks when one of several required gates is absent', () => {
    const result = transition(inProgress('review'), 'advance', {
      now,
      gates: [gate('G-REVIEW')],
    });
    expectBlocked(result, 'review', ['G-REVIEW', 'G-INTEGRATION']);
  });

  it('resume cannot leave blocked without the gate that blocked it', () => {
    const blocked = transition(inProgress('intake'), 'advance', { now });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;

    const resumed = transition(blocked.value, 'resume', {
      now,
      context: DISCOVERY_CONTEXT,
    });
    expectBlocked(resumed, 'intake', ['G-INTAKE']);
  });

  it('resume re-evaluates the same gate without skipping the stage', () => {
    const blocked = transition(inProgress('intake'), 'advance', { now });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;

    const resumed = transition(blocked.value, 'resume', {
      now,
      gates: [gate('G-INTAKE')],
      context: INTAKE_CONTEXT,
    });
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.value.status).toBe('in_progress');
    expect(resumed.value.stage).toBe('intake');
    expect(resumed.value.blockedGateIds).toBeUndefined();

    const advanced = transition(resumed.value, 'advance', {
      now,
      gates: [gate('G-INTAKE')],
      context: DISCOVERY_CONTEXT,
    });
    expect(advanced.ok).toBe(true);
    if (advanced.ok) expect(advanced.value.stage).toBe('discovery');
  });
});
