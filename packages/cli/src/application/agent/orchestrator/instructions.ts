// packages/cli/src/application/agent/orchestrator/instructions.ts
//
// The natural-language instructions an agent receives for one TDD phase. The
// phase decides the goal and the expected verification outcome; a recovery hint
// (why the previous attempt was rejected) is carried in when present.

import type {
  AgentExecutionRequest,
  ExecutionWorkspace,
  RecoveryHint,
} from '@agentic-sdlc-kit/contracts';
import { formatRecoveryInstruction } from '@agentic-sdlc-kit/core';
import type { TddPhase } from './types.js';
import type { TaskDefinition, WorktreeContext } from './worktree-context.js';

export interface InstructionInput {
  readonly featureId: string;
  readonly specTitle: string;
  readonly taskId: string;
  readonly phase: TddPhase;
  readonly task: TaskDefinition;
  readonly ctx: WorktreeContext;
  readonly workspace: ExecutionWorkspace;
  readonly recovery: RecoveryHint | null;
}

const PHASE_GOAL: Record<TddPhase, string> = {
  red: "Write the FAILING test that targets this task's new behavior. The test must fail for the RIGHT reason — an assertion about the missing behavior — not a compile error, missing dependency, missing test file, or timeout.",
  green: "Implement the MINIMUM production code that makes this task's test pass.",
  refactor:
    'Refactor the implementation for clarity and structure while preserving behavior. If no refactor is warranted, make no changes.',
  baseline:
    'Establish the full-project verification baseline before structural changes. No code changes are made in this phase.',
};

function phaseHeader(input: InstructionInput): string {
  const { featureId, specTitle, taskId, phase } = input;
  return `Phase: ${phase} (TDD) for task ${taskId} of feature ${featureId} ("${specTitle}").\n${PHASE_GOAL[phase]}`;
}

function expectationFor(phase: TddPhase): string {
  return phase === 'red'
    ? `The verification command MUST FAIL with an assertion failure.`
    : `The verification command MUST PASS.`;
}

export function buildInstructions(input: InstructionInput): string {
  const { task, ctx, workspace, recovery } = input;
  return [
    phaseHeader(input),
    ...(recovery !== null ? [formatRecoveryInstruction(recovery)] : []),
    `Task: ${task.description}`,
    `Acceptance criteria:\n${task.acceptanceCriteria.map((c) => `- ${c}`).join('\n')}`,
    task.likelyFiles.length > 0 ? `Likely files: ${task.likelyFiles.join(', ')}` : '',
    `Verification (${expectationFor(input.phase)}): ${task.verificationCommand.join(' ')}`,
    `Workspace: ${workspace.rootPath} (git worktree, branch ${workspace.branch ?? 'n/a'}, base ${workspace.baseCommitSha ?? 'n/a'}). Write all files inside the workspace; never touch files outside it.`,
    `Specification: ${ctx.specPath}`,
    `Plan: ${ctx.planPath}`,
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

export function taskKindForPhase(phase: TddPhase): AgentExecutionRequest['taskKind'] {
  return phase === 'red' ? 'test_authoring' : 'implementation';
}
