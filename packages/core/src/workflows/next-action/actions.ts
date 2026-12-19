// packages/core/src/workflows/next-action/actions.ts
// Builders for the protocol's action values. Hosts read this JSON, so every literal keeps the
// key order the protocol has always emitted.

import {
  NEXT_ACTION_SCHEMA_VERSION,
  type NextAction,
  type NextActionBudget,
} from '@agentic-sdlc-kit/contracts';
import type { assessRecovery } from '../../recovery/policy.js';
import { resolveCommandTimeoutMs } from '../../verification/process-runner.js';
import type { ActivePhase } from './types.js';

/** Output bound advertised to hosts; matches ProcessVerificationRunner's default. */
export const DEFAULT_MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

export function protocolConstraints(): { timeoutMs: number; maxOutputBytes: number } {
  return { timeoutMs: resolveCommandTimeoutMs(), maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES };
}

export function startAction(featureId: string): NextAction {
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId,
    status: 'pending',
    requiredAction: 'feature.start',
    verificationCommand: [],
    nextInvocation: `kit feature ${featureId} start`,
    nextTool: { name: 'kit_workflow', input: { featureId, operation: 'start' } },
    blockingQuestions: [],
    advisoryLessons: [],
    constraints: protocolConstraints(),
  };
}

export function completedAction(featureId: string, budget: NextActionBudget | null): NextAction {
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId,
    status: 'completed',
    requiredAction: 'run.completed',
    verificationCommand: [],
    nextInvocation: `kit feature ${featureId} status`,
    blockingQuestions: [],
    advisoryLessons: [],
    ...(budget !== null ? { budget } : {}),
    constraints: protocolConstraints(),
  };
}

export function verifyAction(featureId: string, budget: NextActionBudget | null): NextAction {
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId,
    status: 'in_progress',
    requiredAction: 'feature.verify',
    verificationCommand: [],
    nextInvocation: `kit feature ${featureId} verify`,
    nextTool: { name: 'kit_workflow', input: { featureId, operation: 'finalize' } },
    blockingQuestions: [],
    advisoryLessons: [],
    ...(budget !== null ? { budget } : {}),
    constraints: protocolConstraints(),
  };
}

export interface TaskActionArgs {
  readonly featureId: string;
  readonly taskId: string;
  readonly phase: ActivePhase;
  readonly command: string[];
  readonly lessons: NextAction['advisoryLessons'];
  readonly recovery: ReturnType<typeof assessRecovery>;
  readonly budget: NextActionBudget | null;
}

export function taskAction(args: TaskActionArgs): NextAction {
  const { featureId, taskId, phase, recovery, budget } = args;
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId,
    status: 'in_progress',
    taskId,
    phase,
    requiredAction:
      phase === 'red'
        ? 'task.red'
        : phase === 'green'
          ? 'task.green'
          : phase === 'baseline'
            ? 'task.baseline'
            : 'task.refactor',
    verificationCommand: args.command,
    nextInvocation: `kit feature ${featureId} ${phase} ${taskId}`,
    nextTool: { name: 'kit_workflow', input: { featureId, operation: 'advance' } },
    blockingQuestions: recovery.stopReason === null ? [] : [recovery.stopReason],
    advisoryLessons: args.lessons,
    ...(recovery.hint !== null ? { recoveryHint: recovery.hint } : {}),
    ...(budget !== null ? { budget } : {}),
    constraints: protocolConstraints(),
  };
}
