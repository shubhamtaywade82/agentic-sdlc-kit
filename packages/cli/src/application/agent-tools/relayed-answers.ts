// Agent-relayed answers (ADR-0060 Mechanism C and Amendment 6). OpenCode cannot show Kit's forms, so its
// assistant asks the user in chat and brings the answer back with `kit_submit_approval`.
//
// Kit cannot check that the user said it: the answer is the assistant's word, and every record of it says
// so. That is why only OpenCode gets this, only when it shows no forms, and only for RELAYED_OPERATIONS.
// Both are fixed here. No project file, environment variable or tool argument changes them.

import { randomUUID } from 'node:crypto';
import type { InteractionQuestion } from '@agentic-sdlc-kit/core';
import type { ApprovalToolResult, PromptSpec, ToolContextLike } from './elicitation-bridge.js';

/** The name OpenCode gives when it connects (checked with 1.19.6). */
const RELAY_HOST = 'opencode';

/**
 * What a relayed answer can decide. Left out by the user's choice: every operation in HIGH_IMPACT_OPS,
 * adding a standing approval (it switches later questions off), and the three that let work past a quality
 * gate (accept-changes, approve-red-exception, review-waive).
 */
export const RELAYED_OPERATIONS: ReadonlySet<string> = new Set([
  'elicit',
  'lesson:encode',
  'tune:apply',
  'tune:keep',
]);

const OPEN_MS = 30 * 60_000;

const expired = (open: OpenRequest): boolean => Date.now() - open.askedAt > OPEN_MS;

/** The Kit tool call that asked, so that the answer goes back through the same checks. */
export interface ToolCall {
  readonly name: string;
  readonly args: Record<string, unknown>;
}

interface OpenRequest {
  readonly spec: PromptSpec;
  readonly call: ToolCall;
  readonly askedAt: number;
}

/** The questions this MCP session has handed to the assistant. In memory: a file could be written by anyone. */
export type OpenRequests = Map<string, OpenRequest>;

function isRelayHost(ctx: ToolContextLike): boolean {
  return ctx.clientName === RELAY_HOST && ctx.canElicit === false;
}

/** The question for the assistant to ask, or null when this host or this operation has no relay. */
export function openRelay(ctx: ToolContextLike, spec: PromptSpec): Record<string, unknown> | null {
  const { openRequests, call } = ctx;
  if (openRequests === undefined || call === undefined) return null;
  if (!isRelayHost(ctx) || !RELAYED_OPERATIONS.has(spec.operation)) return null;
  for (const [id, open] of openRequests) {
    if (open.spec.key === spec.key || expired(open)) openRequests.delete(id);
  }
  const requestId = `req-${randomUUID()}`;
  openRequests.set(requestId, { spec, call, askedAt: Date.now() });
  return {
    requestId,
    actionDigest: spec.actionDigest,
    operation: spec.operation,
    summary: spec.summary,
    questions: spec.questions,
    submitTool: 'kit_submit_approval',
    next:
      'Show the user the summary, then ask the questions with the `question` tool, word for word, with these options only. Then call ' +
      '`kit_submit_approval` with the requestId, the actionDigest and `answers` as { <question id>: <what the user ' +
      'picked or typed> }. Never answer for the user. If they dismiss the question, submit nothing and stop.',
  };
}

type SubmitInput = {
  readonly requestId: string;
  readonly actionDigest: string;
  readonly answers?: Readonly<Record<string, string>>;
  readonly confirmPhrase?: string;
  readonly scope?: 'once' | 'session';
};

function answerProblem(question: InteractionQuestion, value: string | undefined): string | null {
  if (value === undefined || value.trim() === '') return question.required ? `no answer for '${question.id}'` : null;
  if (question.options.length === 0 || question.options.includes(value)) return null;
  return `'${question.id}' takes one of: ${question.options.join(', ')}`;
}

/** Why the answers do not fit the questions that were asked, or null. */
function answersProblem(questions: readonly InteractionQuestion[], answers: Readonly<Record<string, string>>): string | null {
  const asked = new Set(questions.map((q) => q.id));
  const extra = Object.keys(answers).find((id) => !asked.has(id));
  if (extra !== undefined) return `'${extra}' was not asked`;
  for (const question of questions) {
    const problem = answerProblem(question, answers[question.id]);
    if (problem !== null) return problem;
  }
  return null;
}

const refuse = (error: string): ApprovalToolResult => ({ ok: false, error: `${error} (nothing changed)` });

/** The request this answer belongs to, or why there is none. */
function findRequest(input: SubmitInput, ctx: ToolContextLike): { open: OpenRequest } | { error: string } {
  if (!isRelayHost(ctx)) {
    return {
      error:
        'only OpenCode, where it cannot show a form, may pass on the user’s answer, and allowAgentRelayed in ' +
        '.ai-kit/project.yml cannot switch it on',
    };
  }
  const open = ctx.openRequests?.get(input.requestId);
  if (open === undefined) return { error: 'this session has no open question with that requestId' };
  if (expired(open)) return { error: 'the question has expired; call the Kit tool again' };
  if (open.spec.actionDigest !== input.actionDigest) return { error: 'actionDigest mismatch' };
  return { open };
}

/**
 * Takes the user's answer from the assistant and calls the tool that asked again with it, so that the answer
 * passes every check a form's answer does. An answer that does not fit leaves the question open.
 */
export async function runKitSubmitApproval(
  input: SubmitInput,
  ctx: ToolContextLike,
  callAgain: (call: ToolCall, ctx: ToolContextLike) => Promise<ApprovalToolResult>,
): Promise<ApprovalToolResult> {
  const found = findRequest(input, ctx);
  if ('error' in found) return refuse(found.error);
  if (input.scope === 'session') return refuse('a relayed answer approves this one time only');
  if (input.confirmPhrase !== undefined) return refuse('no question that takes a confirmPhrase can be relayed');
  const { spec, call, askedAt } = found.open;
  const answers = input.answers ?? {};
  const problem = answersProblem(spec.questions, answers);
  if (problem !== null) return refuse(problem);
  ctx.openRequests?.delete(input.requestId);
  const asked = new Map([[spec.key, askedAt]]);
  const inputResponses = { [spec.key]: { action: 'accept', content: { ...answers } } };
  const result = await callAgain(call, { ...ctx, call, asked, inputResponses, relayed: true });
  if (!('ok' in result) || !result.ok) return result;
  return { ok: true, value: { ...(result.value as object), trustLevel: 'agent-relayed' } };
}
