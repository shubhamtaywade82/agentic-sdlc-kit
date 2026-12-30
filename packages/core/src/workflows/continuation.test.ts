// packages/core/src/workflows/continuation.test.ts
//
// The continuation decision: given the kit's own next action, may the driver
// keep going without asking a person?

import { describe, expect, it } from 'vitest';
import { NextActionSchema, type NextAction } from '@agentic-sdlc-kit/contracts';
import { decideContinuation } from './continuation.js';

function action(overrides: Record<string, unknown> = {}): NextAction {
  return NextActionSchema.parse({
    schemaVersion: 1,
    featureId: 'PROJ-1',
    status: 'in_progress',
    taskId: 'TASK-001',
    phase: 'green',
    requiredAction: 'task.green',
    verificationCommand: ['node', 'test.js'],
    nextInvocation: 'kit feature PROJ-1 green TASK-001',
    blockingQuestions: [],
    advisoryLessons: [],
    constraints: { timeoutMs: 60_000, maxOutputBytes: 1024 },
    ...overrides,
  });
}

function budget(usedRatio: number): NonNullable<NextAction['budget']> {
  return {
    elapsedMinutes: 10,
    runMinutes: 120,
    usedRatio,
    economy: 'normal',
    phaseAttempts: 0,
    phaseMaxAttempts: 3,
  };
}

function hint(gapVerdict: 'first' | 'progress' | 'stuck' | 'oscillating') {
  return {
    classification: 'assertion',
    action: 'feedback',
    reason: 'the command failed with an assertion',
    attempt: 1,
    maxAttempts: 3,
    gapVerdict,
  };
}

describe('decideContinuation', () => {
  it('continues a known next step and names the invocation', () => {
    const decision = decideContinuation(action());
    expect(decision.kind).toBe('continue');
    expect(decision.nextInvocation).toBe('kit feature PROJ-1 green TASK-001');
  });

  it('continues after a rejection that still has a recovery hint', () => {
    expect(decideContinuation(action({ recoveryHint: hint('stuck') })).kind).toBe('continue');
  });

  it('is done when the run is completed', () => {
    const completed = action({ status: 'completed', requiredAction: 'run.completed' });
    expect(decideContinuation(completed).kind).toBe('done');
  });

  it('waits for a person when a question blocks', () => {
    const blocked = action({ blockingQuestions: ['three attempts failed'] });
    const decision = decideContinuation(blocked);
    expect(decision.kind).toBe('wait');
    expect(decision.reason).toContain('three attempts failed');
    expect(decision.nextInvocation).toBeUndefined();
  });

  it('waits on the clarification hold even with no listed question', () => {
    const held = action({ requiredAction: 'human.clarification' });
    expect(decideContinuation(held).kind).toBe('wait');
  });

  it('waits on an action it does not know', () => {
    const unknown = { ...action(), requiredAction: 'deploy.production' } as unknown as NextAction;
    expect(decideContinuation(unknown).kind).toBe('wait');
  });

  it('pauses when the run budget is used up', () => {
    expect(decideContinuation(action({ budget: budget(1) })).kind).toBe('pause');
    expect(decideContinuation(action({ budget: budget(0.99) })).kind).toBe('continue');
  });

  it('pauses when attempts alternate between two gaps', () => {
    const circling = action({ recoveryHint: hint('oscillating') });
    expect(decideContinuation(circling).kind).toBe('pause');
  });
});
