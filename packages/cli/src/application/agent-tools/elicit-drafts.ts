// The clarification questions an assistant fills in from the ticket (ADR-0060 Amendment 4). The first
// `kit_elicit` call without `drafts` asks the assistant for them, so the user is not asked what the ticket says.

import {
  answeredByUser,
  gateStatus,
  QUESTION_BANK,
  recordAnswer,
  type ElicitationRecord,
  type Question,
} from '@agentic-sdlc-kit/core';
import type { ApprovalToolResult } from './elicitation-bridge.js';

export type Drafts = Readonly<Record<string, string>>;

/** The request for drafts, or null when none is open. */
export function draftsNeeded(
  featureId: string,
  applicable: readonly Question[],
  record: ElicitationRecord,
): ApprovalToolResult | null {
  const missing = gateStatus(applicable, record).missingBlocking;
  const open = applicable.filter((q) => q.draftable === true && missing.includes(q.id));
  if (open.length === 0) return null;
  const questions = open.map(({ id, prompt, options }) => ({ id, prompt, options }));
  const next =
    `Fill these in from the ticket and call kit_elicit for ${featureId} again with \`drafts\`. Leave out what the ` +
    'ticket does not say, and pass an empty `drafts` when it says none of them: the user is asked those.';
  return { ok: true, value: { featureId, status: 'drafts-needed', questions, next } };
}

/** The record with the drafts in it. An answer the user gave stays as it is. */
export function withDrafts(
  record: ElicitationRecord,
  drafts: Drafts,
): { ok: true; record: ElicitationRecord } | { ok: false; error: string } {
  let current = record;
  for (const [id, value] of Object.entries(drafts)) {
    const saved = current.answers.find((a) => a.questionId === id);
    if (answeredByUser(current, id) || saved?.value === value.trim()) continue;
    const res = recordAnswer(current, QUESTION_BANK, id, value, 'assumption', new Date());
    if (!res.ok) return { ok: false, error: `Invalid draft for '${id}': ${JSON.stringify(res.error)}` };
    current = res.record;
  }
  return { ok: true, record: current };
}
