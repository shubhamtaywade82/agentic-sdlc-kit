// In-session human approval bridge (ADR-0060).
// Supports dual-era MCP elicitation (MRTR + legacy), standing grants, and opt-in relay.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  acceptCriteriaChanges,
  applicableQuestions,
  computeActionDigest,
  elicitationRecordPath,
  escapeControls,
  gateStatus,
  loadElicitationRecord,
  loadFeatureRunState,
  ownTask,
  QUESTION_BANK,
  readQuestionStacks,
  recordAnswer,
  recordRedException,
  resolveReviewFinding,
  validateFeatureId,
  type InteractionQuestion,
  type Question,
} from '@agentic-sdlc-kit/core';
import {
  findActiveGrant,
  recordScopeGrant,
  requestApproval,
  resolveHostName,
  type ApprovalToolResult,
  type ToolContextLike,
} from './elicitation-bridge.js';

export type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';
export {
  runKitAdminAction,
  runKitElicitExempt,
  runKitLessonDecide,
  runKitSubmitApproval,
  runKitTuneDecide,
} from './extra-approval-tools.js';

const SCOPE_FIELD = {
  type: 'string',
  title: 'Approval scope',
  enum: ['once', 'session', 'always'],
};

function questionField(q: Question): Record<string, unknown> {
  return q.options.length > 0
    ? { type: 'string', title: q.prompt, description: q.why, enum: [...q.options] }
    : { type: 'string', title: q.prompt, description: q.why };
}

function toInteraction(q: Question, required: boolean): InteractionQuestion {
  return { id: q.id, prompt: q.prompt, why: q.why, options: q.options, required };
}

export async function runKitElicit(
  input: { featureId: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const stacksRes = await readQuestionStacks(projectRoot);
  if (!stacksRes.ok) return { ok: false, error: stacksRes.error.message };
  const applicable = applicableQuestions(QUESTION_BANK, stacksRes.value);
  const loaded = await loadElicitationRecord(projectRoot, input.featureId);
  if (!loaded.ok) return { ok: false, error: `${loaded.error.message} (nothing asked, nothing saved)` };
  const record = loaded.value;
  const gate = gateStatus(applicable, record);
  const answeredIds = new Set(record.answers.map((a) => a.questionId));
  const blocking = applicable.filter((q) => gate.missingBlocking.includes(q.id));
  if (blocking.length === 0) {
    return { ok: true, value: { featureId: input.featureId, status: 'no-pending-questions' } };
  }
  const optional = applicable.filter((q) => !q.blocking && !answeredIds.has(q.id));
  const properties: Record<string, unknown> = {};
  for (const q of [...blocking, ...optional]) properties[q.id] = questionField(q);
  const required = blocking.map((q) => q.id);
  const asked = await requestApproval(
    ctx,
    {
      key: `elicit:${input.featureId}`,
      operation: 'elicit',
      featureId: input.featureId,
      summary: `Answer the clarification questions for ${input.featureId}`,
      form: {
        message: `Answer the clarification questions for ${input.featureId}`,
        requestedSchema: { type: 'object', properties, required },
      },
      questions: [
        ...blocking.map((q) => toInteraction(q, true)),
        ...optional.map((q) => toInteraction(q, false)),
      ],
      requiredConfirmPhrase: null,
      actionDigest: computeActionDigest(['elicit', input.featureId], projectRoot),
    },
    projectRoot,
  );
  if (asked.kind === 'return') return asked.result;

  let current = record;
  for (const q of [...blocking, ...optional]) {
    const value = asked.content[q.id];
    if (typeof value !== 'string' || value.trim() === '') continue;
    const res = recordAnswer(current, QUESTION_BANK, q.id, value, 'user', new Date());
    if (!res.ok) return { ok: false, error: `Invalid answer for '${q.id}': ${JSON.stringify(res.error)}` };
    current = res.record;
  }
  const file = elicitationRecordPath(projectRoot, input.featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(current, null, 2) + '\n', 'utf8');
  return { ok: true, value: { featureId: input.featureId, answered: current.answers.length, host: resolveHostName(ctx) } };
}

export async function runKitAcceptChanges(
  input: { featureId: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const host = resolveHostName(ctx);
  const preview = await acceptCriteriaChanges({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host },
    preview: true,
  });
  if (!preview.ok) return { ok: false, error: preview.error.message };
  const active = await findActiveGrant('accept-changes', ctx, projectRoot);
  let mechanism: 'mcp-elicitation' | 'mcp-mrtr' = 'mcp-elicitation';
  if (!active) {
    const msg = `Accept criteria changes for ${input.featureId}?\n${preview.value.report.join('\n')}`;
    const asked = await requestApproval(
      ctx,
      {
        key: `accept-changes:${input.featureId}`,
        operation: 'accept-changes',
        summary: msg,
        form: {
          message: msg,
          requestedSchema: {
            type: 'object',
            properties: {
              confirm: { type: 'boolean', title: 'Accept these changes' },
              __approvalScope: SCOPE_FIELD,
            },
            required: ['confirm'],
          },
        },
        questions: [{ id: 'confirm', prompt: msg, why: 'Re-locks criteria hash', options: ['true', 'false'], required: true }],
        requiredConfirmPhrase: null,
        actionDigest: computeActionDigest(['accept-changes', input.featureId], projectRoot),
      },
      projectRoot,
    );
    if (asked.kind === 'return') return asked.result;
    if (asked.content.confirm !== true) return { needsHuman: true, reason: 'elicitation was declined or cancelled' };
    mechanism = asked.mechanism;
    await recordScopeGrant('accept-changes', String(asked.content.__approvalScope ?? 'once'), ctx, projectRoot);
  }
  const accepted = await acceptCriteriaChanges({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host },
    authorization: {
      mechanism,
      trustLevel: 'host-attested',
      requestId: active?.id ?? randomUUID(),
      outcome: 'accept',
    },
  });
  return accepted.ok ? { ok: true, value: accepted.value } : { ok: false, error: accepted.error.message };
}

export async function runKitApproveRedException(
  input: { featureId: string; taskId: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const run = await loadFeatureRunState(projectRoot, input.featureId);
  if (!run.ok) return { ok: false, error: run.error.message };
  if (ownTask(run.value, input.taskId) === undefined) {
    return { ok: false, error: `Unknown task '${escapeControls(input.taskId)}' in feature run ${input.featureId}` };
  }
  const msg = `Approve a Red exception for ${input.featureId}/${escapeControls(input.taskId)}?`;
  const asked = await requestApproval(
    ctx,
    {
      key: `red-exception:${input.featureId}:${input.taskId}`,
      operation: 'approve-red-exception',
      summary: msg,
      form: {
        message: msg,
        requestedSchema: {
          type: 'object',
          properties: {
            approvedBy: { type: 'string', title: 'Approver' },
            reason: { type: 'string', title: 'Reason' },
            __approvalScope: SCOPE_FIELD,
          },
          required: ['approvedBy', 'reason'],
        },
      },
      questions: [
        { id: 'approvedBy', prompt: 'Approver', why: 'Recorded on the exception', options: [], required: true },
        { id: 'reason', prompt: 'Reason', why: 'Explains why Red cannot fail first', options: [], required: true },
      ],
      requiredConfirmPhrase: null,
      actionDigest: computeActionDigest(['approve-red-exception', input.featureId, input.taskId], projectRoot),
    },
    projectRoot,
  );
  if (asked.kind === 'return') return asked.result;
  const approvedBy = String(asked.content.approvedBy ?? '').trim();
  const reason = String(asked.content.reason ?? '').trim();
  if (!approvedBy || !reason) return { needsHuman: true, reason: 'elicitation response was incomplete' };
  const res = await recordRedException({
    projectRoot,
    featureId: input.featureId,
    taskId: input.taskId,
    approvedBy,
    reason,
    actor: { kind: 'human', host: resolveHostName(ctx) },
    authorization: { mechanism: asked.mechanism, trustLevel: 'host-attested', requestId: randomUUID(), outcome: 'accept' },
  });
  return res.ok ? { ok: true, value: { featureId: input.featureId, taskId: input.taskId } } : { ok: false, error: res.error.message };
}

export async function runKitReviewWaive(
  input: { runId: string; findingId: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.runId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const msg = `Waive review finding ${escapeControls(input.findingId)} in run ${escapeControls(input.runId)}?`;
  const asked = await requestApproval(
    ctx,
    {
      key: `review-waive:${input.runId}:${input.findingId}`,
      operation: 'review-waive',
      summary: msg,
      form: {
        message: msg,
        requestedSchema: {
          type: 'object',
          properties: {
            waiverReason: { type: 'string', title: 'Waiver reason' },
            __approvalScope: SCOPE_FIELD,
          },
          required: ['waiverReason'],
        },
      },
      questions: [{ id: 'waiverReason', prompt: 'Waiver reason', why: 'Audited waiver rationale', options: [], required: true }],
      requiredConfirmPhrase: null,
      actionDigest: computeActionDigest(['review-waive', input.runId, input.findingId], projectRoot),
    },
    projectRoot,
  );
  if (asked.kind === 'return') return asked.result;
  const waiverReason = String(asked.content.waiverReason ?? '').trim();
  if (!waiverReason) return { needsHuman: true, reason: 'elicitation response was incomplete' };
  const res = await resolveReviewFinding({
    projectRoot,
    runId: input.runId,
    findingId: input.findingId,
    disposition: 'waived',
    waiverReason,
    actor: { kind: 'human', host: resolveHostName(ctx) },
    authorization: { mechanism: asked.mechanism, trustLevel: 'host-attested', requestId: randomUUID(), outcome: 'accept' },
  });
  return res.ok ? { ok: true, value: { runId: input.runId, findingId: input.findingId } } : { ok: false, error: res.error.message };
}
