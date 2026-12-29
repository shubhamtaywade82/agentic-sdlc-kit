// Autonomous mode in the Kit tools (ADR-0062). A plain approval is decided on the evidence the assistant
// cites; anything that does not hold is asked as before, with the reasons and the assistant's recommendation.

import {
  assessAutomatic,
  decidesItself,
  type AutomaticAuthorization,
  type AutomaticBasisInput,
} from '@agentic-sdlc-kit/core';
import {
  findActiveGrant,
  requestDecision,
  type ApprovalRecord,
  type ApprovalToolResult,
  type DecisionSpec,
  type ToolContextLike,
} from './elicitation-bridge.js';

export interface AutomaticSpec {
  readonly operation: string;
  /** What is decided, so a decline of it holds for the rest of the session. */
  readonly target: string;
  readonly basis: AutomaticBasisInput | undefined;
  readonly blockers?: () => Promise<readonly string[]> | readonly string[];
}

export type Automatic =
  | { readonly kind: 'automatic'; readonly authorization: AutomaticAuthorization }
  | { readonly kind: 'return'; readonly result: ApprovalToolResult }
  /** Ask the user. `note` says why Kit did not decide, for the question. */
  | { readonly kind: 'ask'; readonly note: string | null };

const ASK: Automatic = { kind: 'ask', note: null };

export const declinedKey = (operation: string, target: string): string => `${operation}:${target}`;

function evidenceNeeded({ operation, target }: AutomaticSpec): ApprovalToolResult {
  const next =
    'Autonomous mode is on. Call this tool again with `basis`: the repository files that support approving ' +
    'and why. Pass empty `sources` when nothing supports it, and the user is asked.';
  return { ok: true, value: { status: 'evidence-needed', operation, target, next } };
}

export async function automaticDecision(
  ctx: ToolContextLike,
  spec: AutomaticSpec,
  projectRoot: string,
): Promise<Automatic> {
  if (!decidesItself(projectRoot, spec.operation)) return ASK;
  // A question the user is answering, or has turned down, stays theirs.
  const answering = Object.keys(ctx.inputResponses ?? {}).length > 0;
  if (spec.basis === undefined) return answering ? ASK : { kind: 'return', result: evidenceNeeded(spec) };
  const blockers = (await spec.blockers?.()) ?? [];
  const assessed = await assessAutomatic(projectRoot, { operation: spec.operation, basis: spec.basis, blockers });
  const declined = ctx.declined?.has(declinedKey(spec.operation, spec.target)) === true;
  if (assessed.ok && !declined && !answering) return { kind: 'automatic', authorization: assessed.authorization };
  const reasons = assessed.ok ? [] : assessed.reasons;
  const why = reasons.length === 0 ? '' : `Kit asks you because ${reasons.join('; ')}.\n`;
  return { kind: 'ask', note: `${why}The assistant recommends approving: ${spec.basis.reason}` };
}

/** Who a decision is recorded under: the kit when it decided by itself, else the user in this host. */
export function decidingActor(
  authorization: { readonly trustLevel: string },
  host: string,
): { kind: 'kit' | 'human'; host: string } {
  return { kind: authorization.trustLevel === 'automatic' ? 'kit' : 'human', host };
}

type Decided =
  | { readonly kind: 'approved'; readonly authorization: ApprovalRecord | AutomaticAuthorization }
  | { readonly kind: 'return'; readonly result: ApprovalToolResult };

/**
 * `requestDecision` with autonomous mode in front of it. A standing approval the user gave comes first.
 */
export async function decideOrAsk(
  ctx: ToolContextLike,
  spec: DecisionSpec & AutomaticSpec,
  projectRoot: string,
): Promise<Decided> {
  if (await findActiveGrant(spec.operation, ctx, projectRoot)) return requestDecision(ctx, spec, projectRoot);
  const auto = await automaticDecision(ctx, spec, projectRoot);
  if (auto.kind === 'return') return auto;
  if (auto.kind === 'automatic') return { kind: 'approved', authorization: auto.authorization };
  const summary = auto.note === null ? spec.summary : `${spec.summary}\n\n${auto.note}`;
  const declined = declinedKey(spec.operation, spec.target);
  return requestDecision(ctx, { ...spec, summary, declinedKey: declined }, projectRoot);
}

/** What a tool adds to its result so the assistant tells the user what was decided without them. */
export function automaticReport(authorization: { readonly trustLevel: string }): object {
  if (authorization.trustLevel !== 'automatic') return {};
  const { operation, basis, reason } = authorization as AutomaticAuthorization;
  const sources = basis.map((ref) => ref.path).join(', ');
  return {
    automatic: true,
    notice: `Approved automatically (${operation}) on ${sources}: ${reason}. Logged as automatic, not as yours.`,
  };
}
