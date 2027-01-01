// Agent-relayed answers (ADR-0060 Mechanism C, Amendments 6 and 8). Where OpenCode, Cursor or Antigravity
// cannot show Kit's form, its assistant asks the user with its own question tool and brings the answer
// back with `kit_submit_approval`.
//
// Kit cannot check that the user said it: the answer is the assistant's word, and every record of it says
// so. That is why only these hosts get this, only when they show no form, and only for RELAYED_OPERATIONS.
// Both are fixed here. No project file, environment variable or tool argument changes them.

import { randomUUID } from 'node:crypto';
import { escapeControls, RECOMMENDATION_CHOICES, type InteractionQuestion } from '@agentic-sdlc-kit/core';
import type { ApprovalToolResult, PromptSpec, ToolContextLike } from './elicitation-bridge.js';

interface RelayHost {
  /** The question tool, as the assistant is told to use it. */
  readonly ask: string;
  /** The host declares forms it may not draw, so a form nobody saw counts as no forms. */
  readonly formFallback: boolean;
}

/** By the name the client gives when it connects. */
const RELAY_HOSTS: ReadonlyMap<string, RelayHost> = new Map([
  // Checked by running OpenCode 1.19.6. Its 2.x beta declares forms; that is left as it was.
  ['opencode', { ask: 'the `question` tool', formFallback: false }],
  // The name the Cursor editor gives. The Cursor CLI's name is not confirmed, so it may not match.
  ['cursor-vscode', { ask: 'the `AskQuestion` tool, or numbered options in chat if you have none', formFallback: true }],
  // Antigravity CLI: checked in the `agy conformance` job.
  ['antigravity-client', { ask: 'the `ask_question` tool', formFallback: true }],
]);

export const fallsBackFromForm = (clientName: string): boolean =>
  RELAY_HOSTS.get(clientName)?.formFallback === true;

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

function relayHost(ctx: ToolContextLike): RelayHost | null {
  if (ctx.canElicit !== false || ctx.clientName === undefined) return null;
  return RELAY_HOSTS.get(ctx.clientName) ?? null;
}

/** The question for the assistant to ask, or null when this host or this operation has no relay. */
export function openRelay(ctx: ToolContextLike, spec: PromptSpec): Record<string, unknown> | null {
  const { openRequests, call } = ctx;
  if (openRequests === undefined || call === undefined) return null;
  const host = relayHost(ctx);
  if (host === null || !RELAYED_OPERATIONS.has(spec.operation)) return null;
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
      `Show the user the summary, then ask the questions with ${host.ask}, word for word, with these options only. ` +
      'Let the user pick several where a question has `multiSelect`, and type their own answer where it has ' +
      '`freeText` or no options. Then call `kit_submit_approval` with the requestId, the actionDigest and `answers` ' +
      'as { <question id>: <what the user picked or typed, as a list for several> }. Never answer for the user, and ' +
      'never pick a recommendation for them. If they dismiss the question or do not answer, submit nothing and stop.',
  };
}

type Answered = string | readonly string[];

type SubmitInput = {
  readonly requestId: string;
  readonly actionDigest: string;
  readonly answers?: Readonly<Record<string, Answered>>;
  readonly confirmPhrase?: string;
  readonly scope?: 'once' | 'session';
};

/** The single options inside one submitted value. A multiple choice may arrive as "a,b". */
function chosen(question: InteractionQuestion, value: Answered): string[] {
  const values = typeof value === 'string' ? [value] : value;
  const parts = question.multiSelect === true
    ? values.flatMap((v) => (question.options.includes(v) ? [v] : v.split(',').map((p) => p.trim())))
    : [...values];
  return parts.filter((part) => part.trim() !== '');
}

function answerProblem(question: InteractionQuestion, value: Answered | undefined): string | null {
  const picked = chosen(question, value ?? []);
  if (picked.length === 0) return question.required ? `no answer for '${question.id}'` : null;
  if (question.multiSelect !== true && picked.length > 1) return `'${question.id}' takes one answer`;
  if (picked.length > 1 && picked.some((part) => RECOMMENDATION_CHOICES.includes(part))) {
    return `'${question.id}': a recommendation choice is picked on its own`;
  }
  if (question.options.length === 0 || question.freeText === true) return null;
  if (picked.every((part) => question.options.includes(part))) return null;
  return `'${question.id}' takes ${question.multiSelect === true ? 'any' : 'one'} of: ${question.options.join(', ')}`;
}

/** Why the answers do not fit the questions that were asked, or null. */
function answersProblem(
  questions: readonly InteractionQuestion[],
  answers: Readonly<Record<string, Answered>>,
): string | null {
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

/** What the server read from the connection, so a user can report a host that did not match. */
function connection(ctx: ToolContextLike): string {
  const name = escapeControls(ctx.clientName ?? 'unnamed').slice(0, 64);
  return `this client is '${name}', forms: ${ctx.canElicit === true ? 'yes' : 'no'}`;
}

/** The request this answer belongs to, or why there is none. */
function findRequest(input: SubmitInput, ctx: ToolContextLike): { open: OpenRequest } | { error: string } {
  if (relayHost(ctx) === null) {
    return {
      error:
        'only OpenCode, Cursor or Antigravity, where it cannot show a form, may pass on the user’s answer, and ' +
        `allowAgentRelayed in .ai-kit/project.yml cannot switch it on; ${connection(ctx)}`,
    };
  }
  const open = ctx.openRequests?.get(input.requestId);
  if (open === undefined) {
    return { error: `this session has no open question with that requestId; ${connection(ctx)}` };
  }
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
