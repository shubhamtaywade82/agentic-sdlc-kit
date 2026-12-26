// Dual-era MCP elicitation bridge, standing grants, and opt-in native relay (ADR-0060).

import {
  createPendingApproval,
  isAgentRelayedAllowed,
  loadUserGrants,
  matchGrant,
  saveGrant,
  type ApprovalGrant,
  type InteractionQuestion,
} from '@agentic-sdlc-kit/core';

export interface ElicitForm {
  readonly message: string;
  readonly requestedSchema: {
    readonly type: 'object';
    readonly properties: Record<string, unknown>;
    readonly required?: readonly string[];
  };
}

export interface ToolContextLike {
  readonly mcpReq?: {
    readonly elicitInput?: (params: unknown) => Promise<unknown>;
    readonly inputResponses?: Record<string, unknown>;
  };
  readonly clientName?: string;
  readonly protocolEra?: '2025' | '2026-07-28';
  readonly sessionGrants?: ApprovalGrant[];
}

export type ApprovalToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string }
  | {
      readonly needsHuman: true;
      readonly reason: string;
      readonly mode?: string;
      readonly interaction?: Record<string, unknown>;
    }
  | { readonly inputRequired: { readonly key: string; readonly message: string; readonly requestedSchema: ElicitForm['requestedSchema'] } };

export interface PromptSpec {
  readonly key: string;
  readonly operation: string;
  readonly featureId?: string;
  readonly summary: string;
  readonly form: ElicitForm;
  readonly questions: readonly InteractionQuestion[];
  readonly requiredConfirmPhrase: string | null;
  readonly actionDigest: string;
}

const SAFE_HOST_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function resolveHostName(ctx: ToolContextLike): string {
  const raw = (ctx.clientName ?? process.env['KIT_HOST'] ?? 'mcp-client').trim();
  const normalized = raw.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  return SAFE_HOST_RE.test(normalized) ? normalized : 'mcp-client';
}

/**
 * The operations an agent may answer on the user's behalf (ADR-0060 Mechanism C). None: a repository
 * file cannot loosen who approves, and no user-owned setting for it exists yet.
 */
export const AGENT_RELAY_OPS: readonly string[] = [];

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

async function fallbackResult(
  projectRoot: string,
  spec: PromptSpec,
  reason: string,
): Promise<ApprovalToolResult> {
  process.stderr.write(`kit mcp approval fallback (${spec.operation}): ${reason}\n`);
  if (!isAgentRelayedAllowed(spec.operation, AGENT_RELAY_OPS)) {
    return { needsHuman: true, reason };
  }
  const pending = await createPendingApproval(projectRoot, {
    operation: spec.operation,
    ...(spec.featureId ? { featureId: spec.featureId } : {}),
    actionDigest: spec.actionDigest,
    summary: spec.summary,
    requiredConfirmPhrase: spec.requiredConfirmPhrase,
    questions: spec.questions,
  });
  return {
    needsHuman: true,
    mode: 'native-question-relay',
    reason,
    interaction: {
      requestId: pending.requestId,
      actionDigest: pending.actionDigest,
      summary: pending.summary,
      requiredConfirmPhrase: pending.requiredConfirmPhrase,
      questions: pending.questions,
      submitTool: 'kit_submit_approval',
    },
  };
}

function readMrtrResponse(
  ctx: ToolContextLike,
  key: string,
): { action?: string; content?: Record<string, unknown> } | undefined {
  const entry = ctx.mcpReq?.inputResponses?.[key];
  return entry && typeof entry === 'object'
    ? (entry as { action?: string; content?: Record<string, unknown> })
    : undefined;
}

export async function requestApproval(
  ctx: ToolContextLike,
  spec: PromptSpec,
  projectRoot: string,
): Promise<
  | { kind: 'accepted'; content: Record<string, unknown>; mechanism: 'mcp-elicitation' | 'mcp-mrtr' }
  | { kind: 'return'; result: ApprovalToolResult }
> {
  const mrtr = readMrtrResponse(ctx, spec.key);
  if (mrtr !== undefined) {
    if (mrtr.action === 'accept' && mrtr.content) {
      return { kind: 'accepted', content: mrtr.content, mechanism: 'mcp-mrtr' };
    }
    return { kind: 'return', result: { needsHuman: true, reason: `elicitation ${mrtr.action ?? 'declined'}` } };
  }
  if (ctx.protocolEra === '2026-07-28') {
    return {
      kind: 'return',
      result: { inputRequired: { key: spec.key, message: spec.form.message, requestedSchema: spec.form.requestedSchema } },
    };
  }
  const fn = ctx.mcpReq?.elicitInput;
  if (typeof fn !== 'function') {
    return { kind: 'return', result: await fallbackResult(projectRoot, spec, 'elicitation is not supported by this client') };
  }
  try {
    const raw = (await fn({ mode: 'form', ...spec.form })) as { action?: string; content?: Record<string, unknown> } | null;
    if (!raw || raw.action !== 'accept' || !raw.content) {
      return { kind: 'return', result: { needsHuman: true, reason: `elicitation was ${raw?.action ?? 'declined'}` } };
    }
    return { kind: 'accepted', content: raw.content, mechanism: 'mcp-elicitation' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { kind: 'return', result: await fallbackResult(projectRoot, spec, `elicitation failed: ${msg}`) };
  }
}
