// The one way a Kit tool asks the user (ADR-0060): return the question, and act when the host calls the
// tool again with the answer. The MCP SDK carries that round trip on the 2026-07-28 revision and, through
// its own shim, on 2025-era connections, so no tool here sends a request to the host itself.

import { randomUUID } from 'node:crypto';
import {
  computeActionDigest,
  ignoredApprovalsNote,
  loadUserGrants,
  matchGrant,
  saveGrant,
  typedRoute,
  type ApprovalGrant,
  type InteractionQuestion,
} from '@agentic-sdlc-kit/core';
import type { Unasked } from './clarification-choices.js';
import { fallsBackFromForm, openRelay, type OpenRequests, type ToolCall } from './relayed-answers.js';

/** One form field. `enum` makes a text field a single choice; a multiple choice is a box per option. */
export type ElicitField =
  | { type: 'string'; title?: string; description?: string; enum?: string[] }
  | { type: 'boolean'; title?: string; description?: string };

export interface ElicitForm {
  readonly message: string;
  readonly requestedSchema: { type: 'object'; properties: Record<string, ElicitField>; required?: string[] };
}

/** What one tool call knows about its host. Fresh per call, except the session state it carries. */
export interface ToolContextLike {
  /** The host declared that it can show a form. */
  readonly canElicit?: boolean;
  /** The host's answers to what this call asked in its previous round. */
  readonly inputResponses?: Readonly<Record<string, unknown>>;
  readonly clientName?: string;
  readonly sessionGrants?: ApprovalGrant[];
  /** What the user turned down in this session. Autonomous mode never decides it over them. */
  readonly declined?: Set<string>;
  /** When each open question was asked. An answer to a question that is not open is ignored. */
  readonly asked?: Map<string, number>;
  /** How many questions this call has already put to the user. */
  readonly round?: number;
  /** The questions handed to the assistant, and the call that asks. See relayed-answers.ts. */
  readonly openRequests?: OpenRequests;
  readonly call?: ToolCall;
  /** The answer in this call was passed on by the assistant, not taken from a form. */
  readonly relayed?: boolean;
  /** Clients whose form was turned down before anyone could read it. They are not sent one again. */
  readonly formUnshown?: Set<string>;
  /** Features the user told Kit not to ask about again. See clarification-choices.ts. */
  readonly unasked?: Unasked;
}

export type ApprovalToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string }
  | {
      readonly needsHuman: true;
      readonly reason: string;
      /** How the user can still decide inside this session. Absent when the user has just refused. */
      readonly route?: string;
      /** For the clarification questions: how many answers are saved, and which are still open. */
      readonly answered?: number;
      readonly remaining?: readonly string[];
      /** What was filled in for the user, to show them. */
      readonly notice?: string;
      readonly mode?: string;
      readonly interaction?: Record<string, unknown>;
    }
  | { readonly inputRequired: { readonly key: string; readonly message: string; readonly requestedSchema: ElicitForm['requestedSchema'] } };

export interface PromptSpec {
  readonly key: string;
  readonly operation: string;
  readonly featureId?: string;
  readonly summary: string;
  /** What the user can type instead when this host cannot show the question, if anything. */
  readonly route?: string;
  readonly form: ElicitForm;
  readonly questions: readonly InteractionQuestion[];
  readonly requiredConfirmPhrase: string | null;
  readonly actionDigest: string;
  /** Remembered in the session when the user turns this down. */
  readonly declinedKey?: string;
}

const SAFE_HOST_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function resolveHostName(ctx: ToolContextLike): string {
  const raw = (ctx.clientName ?? process.env['KIT_HOST'] ?? 'mcp-client').trim();
  const normalized = raw.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  return SAFE_HOST_RE.test(normalized) ? normalized : 'mcp-client';
}

/** How an approval is recorded, in the shape the core workflows keep in the journal. */
export interface ApprovalRecord {
  readonly mechanism: 'mcp-elicitation' | 'native-question-relay' | 'autonomous-policy';
  readonly trustLevel: 'host-attested' | 'agent-relayed' | 'automatic';
  readonly requestId: string;
  readonly outcome: 'accept';
}

function approvalRecord(ctx: ToolContextLike, requestId: string = randomUUID()): ApprovalRecord {
  return ctx.relayed === true
    ? { mechanism: 'native-question-relay', trustLevel: 'agent-relayed', requestId, outcome: 'accept' }
    : { mechanism: 'mcp-elicitation', trustLevel: 'host-attested', requestId, outcome: 'accept' };
}

/** The name a decision is signed with. A relayed one never reads as the user's own. */
export function signedBy(ctx: ToolContextLike): string {
  return ctx.relayed === true ? `relayed by ${resolveHostName(ctx)}` : resolveHostName(ctx);
}

/** Standing grants come from this session or the user's own configuration, never from the repository. */
export async function findActiveGrant(
  op: string,
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalGrant | null> {
  const session = ctx.sessionGrants ?? [];
  const user = await loadUserGrants();
  return matchGrant(op, [...session, ...user], projectRoot);
}

export async function recordScopeGrant(
  op: string,
  scope: string | undefined,
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalGrant | null> {
  if (scope !== 'session' && scope !== 'always') return null;
  const host = resolveHostName(ctx);
  if (scope === 'session') {
    const grant: ApprovalGrant = {
      id: `sess-${Date.now()}`,
      pattern: op,
      scope: 'session',
      repo: projectRoot,
      grantedVia: 'host-attested',
      host,
      createdAt: new Date().toISOString(),
    };
    ctx.sessionGrants?.push(grant);
    return grant;
  }
  const saved = await saveGrant({
    pattern: op,
    scope: 'always',
    repo: '*',
    grantedVia: 'host-attested',
    host,
  });
  return saved.ok ? saved.grant : null;
}

function fallbackResult(ctx: ToolContextLike, spec: PromptSpec, reason: string): ApprovalToolResult {
  process.stderr.write(`kit mcp approval fallback (${spec.operation}): ${reason}\n`);
  const interaction = openRelay(ctx, spec);
  return {
    needsHuman: true,
    reason,
    ...(spec.route ? { route: spec.route } : {}),
    ...(interaction ? { mode: 'native-question-relay', interaction } : {}),
  };
}

// No person reads and dismisses a question this fast: a host that declares forms but cannot draw them
// (Cursor CLI 2026.11.05) declines within milliseconds.
const UNSEEN_MS = 300;

/** The answer to `key`, once, and how long it took. Undefined when this session has not asked it. */
function takeAnswer(
  ctx: ToolContextLike,
  key: string,
): { action?: string; content?: Record<string, unknown>; elapsedMs: number } | undefined {
  const answer = ctx.inputResponses?.[key];
  const askedAt = ctx.asked?.get(key);
  if (askedAt === undefined || answer === null || typeof answer !== 'object') return undefined;
  ctx.asked?.delete(key);
  return { ...answer, elapsedMs: Date.now() - askedAt };
}

/**
 * A host that declares forms and cannot draw them is treated as having none, for the rest of the session,
 * where its assistant can ask instead. Otherwise the relayed answer would meet another unshown form.
 */
function withoutForms(ctx: ToolContextLike): ToolContextLike {
  if (ctx.clientName === undefined || !fallsBackFromForm(ctx.clientName)) return ctx;
  ctx.formUnshown?.add(ctx.clientName);
  return { ...ctx, canElicit: false };
}

/**
 * Puts one question to the user. The first call returns the form for the host to show; the host calls
 * the tool again with the answer, and only an accepted form with content gets past `return`.
 */
export async function requestApproval(
  ctx: ToolContextLike,
  spec: PromptSpec,
): Promise<
  | { kind: 'accepted'; content: Record<string, unknown>; authorization: ApprovalRecord }
  | { kind: 'return'; result: ApprovalToolResult }
> {
  const answer = takeAnswer(ctx, spec.key);
  if (answer === undefined) {
    if (ctx.canElicit !== true || ctx.asked === undefined) {
      const reason = 'this host cannot show questions from Kit';
      return { kind: 'return', result: fallbackResult(ctx, spec, reason) };
    }
    ctx.asked.set(spec.key, Date.now());
    const { message, requestedSchema } = spec.form;
    return { kind: 'return', result: { inputRequired: { key: spec.key, message, requestedSchema } } };
  }
  if (answer.action === 'accept') {
    const content = answer.content ?? {};
    if (Object.keys(content).length > 0) return { kind: 'accepted', content, authorization: approvalRecord(ctx) };
    const host = answer.elapsedMs < UNSEEN_MS ? withoutForms(ctx) : ctx;
    return { kind: 'return', result: fallbackResult(host, spec, 'the form came back empty') };
  }
  if (answer.elapsedMs < UNSEEN_MS) {
    const reason = 'the host turned the question down without showing it to the user';
    return { kind: 'return', result: fallbackResult(withoutForms(ctx), spec, reason) };
  }
  if (spec.declinedKey !== undefined) ctx.declined?.add(spec.declinedKey);
  const reason = answer.action === 'decline' ? 'the user declined' : 'the user closed the question without answering';
  return { kind: 'return', result: { needsHuman: true, reason } };
}

const DECISIONS = {
  once: 'Approve once',
  session: 'Approve for this session',
  always: 'Always approve, in every repository',
  reject: 'Reject',
} as const;

export interface DecisionSpec {
  readonly operation: string;
  /** The equivalent `kit` arguments: the identity of the action, and what the user can type instead. */
  readonly argv: readonly string[];
  readonly summary: string;
  /** High-impact operations are approved by typing this, not by picking an option. */
  readonly phrase?: string;
  readonly declinedKey?: string;
}

function decisionForm({ summary, phrase }: DecisionSpec, note: string | null): ElicitForm {
  const message = note === null ? summary : `${summary}\n\n${note}`;
  const options = Object.values(DECISIONS);
  if (phrase === undefined) {
    return {
      message,
      requestedSchema: {
        type: 'object',
        properties: { decision: { type: 'string', title: 'Your decision', enum: options } },
        required: ['decision'],
      },
    };
  }
  const scopes = options.filter((option) => option !== DECISIONS.reject);
  return {
    message,
    requestedSchema: {
      type: 'object',
      properties: {
        confirmPhrase: { type: 'string', title: `Type ${phrase} to approve` },
        scope: { type: 'string', title: 'How long this approval lasts', enum: scopes },
      },
      required: ['confirmPhrase'],
    },
  };
}

/** The scope the user approved, or null when the answer is anything but an approval. */
function approvedScope(spec: DecisionSpec, content: Record<string, unknown>): 'once' | 'session' | 'always' | null {
  const picked = spec.phrase === undefined ? content['decision'] : (content['scope'] ?? DECISIONS.once);
  if (spec.phrase !== undefined && String(content['confirmPhrase'] ?? '').trim() !== spec.phrase) return null;
  const scope = (['once', 'session', 'always'] as const).find((s) => DECISIONS[s] === picked);
  return scope ?? null;
}

/**
 * One approve-or-reject decision, asked at most once: a standing grant the user gave earlier answers it.
 * Returns the approval to record, or the result to hand back.
 */
export async function requestDecision(
  ctx: ToolContextLike,
  spec: DecisionSpec,
  projectRoot: string,
): Promise<{ kind: 'approved'; authorization: ApprovalRecord } | { kind: 'return'; result: ApprovalToolResult }> {
  const grant = await findActiveGrant(spec.operation, ctx, projectRoot);
  if (grant) return { kind: 'approved', authorization: approvalRecord(ctx, grant.id) };
  const actionDigest = computeActionDigest([...spec.argv, spec.summary], projectRoot);
  const asked = await requestApproval(
    ctx,
    {
      // The digest covers the text shown, so an answer cannot approve something that changed meanwhile.
      key: `${spec.operation}:${actionDigest.slice(0, 16)}`,
      operation: spec.operation,
      summary: spec.summary,
      route: typedRoute(spec.argv),
      form: decisionForm(spec, await ignoredApprovalsNote()),
      questions: [
        {
          id: spec.phrase === undefined ? 'decision' : 'confirmPhrase',
          prompt: spec.summary,
          why: `Approves ${spec.operation}`,
          // For an answer the assistant passes on, which never lasts longer than this once.
          options: spec.phrase === undefined ? [DECISIONS.once, DECISIONS.reject] : [],
          required: true,
        },
      ],
      requiredConfirmPhrase: spec.phrase ?? null,
      actionDigest,
      ...(spec.declinedKey !== undefined ? { declinedKey: spec.declinedKey } : {}),
    },
  );
  if (asked.kind === 'return') return asked;
  const scope = approvedScope(spec, asked.content);
  if (scope === null) {
    if (spec.declinedKey !== undefined) ctx.declined?.add(spec.declinedKey);
    if (spec.phrase === undefined) return { kind: 'return', result: { needsHuman: true, reason: 'the user declined' } };
    return { kind: 'return', result: { ok: false, error: `confirmation phrase must be '${spec.phrase}'` } };
  }
  await recordScopeGrant(spec.operation, scope, ctx, projectRoot);
  return { kind: 'approved', authorization: asked.authorization };
}
