// packages/cli/src/application/agent/providers/claude-code/provider/results.ts
//
// Honest result values. Every outcome is a VALUE on the result: cancelled,
// interrupted, failed, or completed. Only a final result with success and no
// error is `completed`; an unrecognised error shape fails closed. Refusals that
// never spawned a process are built here too.

import {
  AGENT_EXECUTION_SCHEMA_VERSION,
  type AgentExecutionError,
  type AgentExecutionHandle,
  type AgentExecutionRequest,
  type AgentExecutionResult,
  type AgentEventSink,
} from '@agentic-sdlc-kit/contracts';
import { generateResumeToken } from '../resume-store.js';
import type { ClaudeFinalResult } from '../stream-parser.js';
import type { ExecutionEventStream } from './event-stream.js';
import { PROVIDER_ID, type ExitInfo, type SpawnContext } from './types.js';

export interface BuildInput {
  readonly ctx: SpawnContext;
  readonly finalResult: ClaudeFinalResult | undefined;
  readonly weCancelled: boolean;
  readonly boundExceeded: boolean;
  readonly durationMs: number;
  readonly stderrTail: string;
  readonly exitInfo: ExitInfo | undefined;
}

type Base = ReturnType<typeof baseOf>;
type Usage = AgentExecutionResult['usage'];
type Session = AgentExecutionResult['session'];

export function withMods(summary: string, modsNote: string | undefined): string {
  return modsNote ? `${summary} [${modsNote}]` : summary;
}

/** A result for paths that never spawned a process. */
export function directResult(
  request: AgentExecutionRequest,
  status: AgentExecutionResult['status'],
  summary: string,
  errors: AgentExecutionError[],
): AgentExecutionResult {
  return {
    schemaVersion: AGENT_EXECUTION_SCHEMA_VERSION,
    executionId: request.executionId,
    workflowRunId: request.workflowRunId,
    taskId: request.taskId,
    providerId: PROVIDER_ID,
    status,
    summary,
    proposedArtifacts: [],
    requestedApprovals: [],
    errors,
  };
}

/** Resume refusals are failed results (honest values), never throws. */
export function resumeRefusal(executionId: string, message: string): AgentExecutionResult {
  return {
    schemaVersion: AGENT_EXECUTION_SCHEMA_VERSION,
    executionId,
    workflowRunId: 'run-resume' as AgentExecutionResult['workflowRunId'],
    taskId: 'task-resume' as AgentExecutionResult['taskId'],
    providerId: PROVIDER_ID,
    status: 'failed',
    summary: message,
    proposedArtifacts: [],
    requestedApprovals: [],
    errors: [{ code: 'SESSION_EXPIRED', message, retryable: false }],
  };
}

/** A handle whose result() is already decided (no spawn happened). */
export function settledHandle(
  executionId: string,
  stream: ExecutionEventStream,
  produce: () => AgentExecutionResult,
): Promise<AgentExecutionHandle> {
  const promise = Promise.resolve(produce());
  return Promise.resolve({
    executionId,
    result: () => promise,
    events: (sink: AgentEventSink) => stream.subscribe(sink),
  });
}

function baseOf(ctx: SpawnContext) {
  return {
    schemaVersion: AGENT_EXECUTION_SCHEMA_VERSION,
    executionId: ctx.executionId,
    workflowRunId: ctx.workflowRunId,
    taskId: ctx.taskId,
    providerId: PROVIDER_ID,
    proposedArtifacts: [],
    requestedApprovals: [],
    errors: [] as AgentExecutionError[],
  };
}

/** Cancellation (SIGINT, gateway cancel, budget breach): a VALUE. */
function cancelledResult(base: Base, input: BuildInput): AgentExecutionResult {
  return {
    ...base,
    status: 'cancelled',
    summary: withMods('claude-code execution cancelled before completion', input.ctx.modsNote),
    usage: { durationMs: input.durationMs },
    errors: [
      {
        code: 'CANCELLED',
        message: 'execution aborted (SIGINT, gateway cancel, or budget breach)',
        retryable: false,
      },
    ],
  };
}

/** Bounded output: a budget-class failure, never silent continuation. */
function boundResult(base: Base, input: BuildInput, maxOutputBytes: number): AgentExecutionResult {
  return {
    ...base,
    status: 'failed',
    summary: withMods(
      `claude-code output exceeded the bounded limit of ${maxOutputBytes} bytes and the process was killed`,
      input.ctx.modsNote,
    ),
    usage: { durationMs: input.durationMs },
    errors: [{ code: 'BUDGET_EXCEEDED', message: 'output byte bound exceeded', retryable: false }],
  };
}

interface Finished {
  readonly base: Base;
  readonly input: BuildInput;
  readonly final: ClaudeFinalResult;
  readonly usage: Usage;
  readonly session: Session;
}

function usageOf(final: ClaudeFinalResult, durationMs: number) {
  return {
    durationMs: final.durationMs ?? durationMs,
    ...(final.inputTokens !== undefined ? { inputTokens: final.inputTokens } : {}),
    ...(final.outputTokens !== undefined ? { outputTokens: final.outputTokens } : {}),
    ...(final.totalCostUsd !== undefined
      ? { estimatedCost: final.totalCostUsd, currency: 'USD' }
      : {}),
  };
}

/**
 * The session + resume credential: token generated here, persisted ENCRYPTED
 * by the caller; the gateway holds it in memory only.
 */
function sessionOf(final: ClaudeFinalResult): Session {
  return final.sessionId !== undefined
    ? { sessionId: final.sessionId, resumeToken: generateResumeToken() }
    : undefined;
}

function completedResult(f: Finished): AgentExecutionResult {
  const result: AgentExecutionResult = {
    ...f.base,
    status: 'completed',
    summary: withMods(f.final.text || 'claude-code completed without a final message', f.input.ctx.modsNote),
    ...(f.session ? { session: f.session } : {}),
    usage: f.usage,
  };
  return result;
}

function maxTurnsResult(f: Finished): AgentExecutionResult {
  const result: AgentExecutionResult = {
    ...f.base,
    status: 'failed',
    summary: withMods(
      f.final.text || 'claude-code hit the derived --max-turns bound before completing',
      f.input.ctx.modsNote,
    ),
    ...(f.session ? { session: f.session } : {}),
    usage: f.usage,
    errors: [
      {
        code: 'BUDGET_EXCEEDED',
        message: 'turn bound (--max-turns) reached before completion',
        retryable: false,
      },
    ],
  };
  return result;
}

/** error_during_execution, or an error shape we do not recognise: fail closed as a failure, never completed. */
function errorResult(f: Finished): AgentExecutionResult {
  const { text } = f.final;
  const stderrTail = f.input.stderrTail;
  const blob = `${text} ${stderrTail}`;
  const denied = /permission|not allowed|denied|unauthorized/i.test(blob);
  const result: AgentExecutionResult = {
    ...f.base,
    status: 'failed',
    summary: withMods(text || stderrTail || 'claude-code execution failed', f.input.ctx.modsNote),
    ...(f.session ? { session: f.session } : {}),
    usage: f.usage,
    errors: [
      {
        code: denied ? 'CAPABILITY_DENIED' : 'PROVIDER_INTERNAL',
        message: (text || stderrTail || 'claude-code reported an execution error').slice(0, 500),
        retryable: false,
      },
    ],
  };
  return result;
}

function fromFinalResult(base: Base, input: BuildInput, final: ClaudeFinalResult): AgentExecutionResult {
  const finished: Finished = {
    base,
    input,
    final,
    usage: usageOf(final, input.durationMs),
    session: sessionOf(final),
  };
  if (final.subtype === 'success' && !final.isError) return completedResult(finished);
  if (final.subtype === 'error_max_turns') return maxTurnsResult(finished);
  return errorResult(finished);
}

/**
 * No final result object: the CLI crashed, was killed by a signal, or violated
 * the stream contract. Honest statuses, never `completed`.
 */
function withoutFinalResult(base: Base, input: BuildInput): AgentExecutionResult {
  const { exitInfo, stderrTail, durationMs, ctx } = input;
  const killedBySignal = exitInfo?.signal !== null && exitInfo?.signal !== undefined;
  const message = stderrTail
    ? `claude-code process ended without a result object: ${stderrTail.slice(-300)}`
    : 'claude-code process ended without a result object';
  return {
    ...base,
    status: killedBySignal || exitInfo?.code === 0 || exitInfo === undefined ? 'interrupted' : 'failed',
    summary: withMods(message, ctx.modsNote),
    usage: { durationMs },
    errors: [
      {
        code: exitInfo?.code !== undefined && exitInfo.code !== null && exitInfo.code !== 0 ? 'PROVIDER_INTERNAL' : 'UNKNOWN',
        message:
          `stream ended without a result object ` +
          `(exit ${exitInfo?.code ?? 'n/a'}${exitInfo?.signal ? `, signal ${exitInfo.signal}` : ''})`,
        retryable: false,
      },
    ],
  };
}

/** Maps the settled process (exit, bounds, final result) onto the honest result value. */
export function buildExecutionResult(input: BuildInput, maxOutputBytes: number): AgentExecutionResult {
  const base = baseOf(input.ctx);
  if (input.weCancelled && !input.boundExceeded) return cancelledResult(base, input);
  if (input.boundExceeded) return boundResult(base, input, maxOutputBytes);
  if (input.finalResult) return fromFinalResult(base, input, input.finalResult);
  return withoutFinalResult(base, input);
}
