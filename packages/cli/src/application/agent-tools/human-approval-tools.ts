// In-session human approval bridge (ADR-0060).
// Clarification answers, criteria changes, Red exceptions and review waivers. The asking itself is in
// elicitation-bridge.ts.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  acceptCriteriaChanges,
  acceptControlPins,
  acceptFeatureChanges,
  answeredByUser,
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
  typedRoute,
  validateFeatureId,
  type ElicitationRecord,
  type InteractionQuestion,
  type Question,
} from '@agentic-sdlc-kit/core';
import {
  requestApproval,
  requestDecision,
  resolveHostName,
  type ApprovalToolResult,
  type ElicitField,
  type PromptSpec,
  type ToolContextLike,
} from './elicitation-bridge.js';
import { draftNotice } from '../notices.js';
import { draftsNeeded, withDrafts, type Drafts } from './elicit-drafts.js';

export type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';
export {
  runKitAdminAction,
  runKitElicitExempt,
  runKitLessonDecide,
  runKitSubmitApproval,
  runKitTuneDecide,
} from './extra-approval-tools.js';

/** Hosts cut long field titles, so a form with one question carries it in its message instead. */
function questionField(q: Question, required: boolean): ElicitField {
  const text = required
    ? { type: 'string' as const, title: 'Your answer' }
    : { type: 'string' as const, title: q.prompt, description: q.why };
  return q.options.length > 0 ? { ...text, enum: [...q.options] } : text;
}

function toInteraction(q: Question, required: boolean): InteractionQuestion {
  return { id: q.id, prompt: q.prompt, why: q.why, options: q.options, required };
}

// A host may stop a tool call that keeps asking: the MCP client SDK gives up after 10 rounds.
const QUESTIONS_PER_CALL = 9;

interface ElicitStep {
  readonly key: string;
  readonly message: string;
  readonly questions: readonly Question[];
  readonly required: boolean;
}

/** One blocking question per form, in bank order; the optional ones share a last form. */
function nextStep(featureId: string, applicable: readonly Question[], record: ElicitationRecord): ElicitStep | null {
  const missing = new Set(gateStatus(applicable, record).missingBlocking);
  const blocking = applicable.filter((q) => q.blocking && (missing.has(q.id) || answeredByUser(record, q.id)));
  const index = blocking.findIndex((q) => missing.has(q.id));
  const q = blocking[index];
  if (q !== undefined) {
    const message = `${featureId}, question ${index + 1} of ${blocking.length}: ${q.prompt} ${q.why}`;
    return { key: `elicit:${featureId}:${q.id}`, message, questions: [q], required: true };
  }
  const answered = new Set(record.answers.map((a) => a.questionId));
  const optional = applicable.filter((o) => !o.blocking && !answered.has(o.id));
  if (optional.length === 0) return null;
  const message = `${featureId}: the required questions are done. These are optional, so leave blank what you do not know yet.`;
  return { key: optionalKey(featureId), message, questions: optional, required: false };
}

const optionalKey = (featureId: string): string => `elicit:${featureId}:optional`;

function stepSpec(featureId: string, step: ElicitStep, projectRoot: string): PromptSpec {
  const first = step.questions[0]!;
  const example = `${first.id}=${first.options[0] ?? '<your answer>'}`;
  const ids = step.questions.map((q) => q.id);
  return {
    key: step.key,
    operation: 'elicit',
    featureId,
    summary: step.message,
    route: typedRoute(['elicit', featureId, '--answer', example]),
    form: {
      message: step.message,
      requestedSchema: {
        type: 'object',
        properties: Object.fromEntries(step.questions.map((q) => [q.id, questionField(q, step.required)])),
        ...(step.required ? { required: ids } : {}),
      },
    },
    questions: step.questions.map((q) => toInteraction(q, step.required)),
    requiredConfirmPhrase: null,
    actionDigest: computeActionDigest(['elicit', featureId, ...ids], projectRoot),
  };
}

function recordStep(
  record: ElicitationRecord,
  step: ElicitStep,
  content: Record<string, unknown>,
): { ok: true; record: ElicitationRecord } | { ok: false; error: string } {
  let current = record;
  for (const q of step.questions) {
    const value = content[q.id];
    if (typeof value !== 'string' || value.trim() === '') continue;
    const res = recordAnswer(current, QUESTION_BANK, q.id, value, 'user', new Date());
    if (!res.ok) return { ok: false, error: `Invalid answer for '${q.id}': ${JSON.stringify(res.error)}` };
    current = res.record;
  }
  if (step.required && current === record) return { ok: false, error: `No answer for '${step.questions[0]!.id}'` };
  return { ok: true, record: current };
}

async function saveAnswers(projectRoot: string, record: ElicitationRecord): Promise<void> {
  const file = elicitationRecordPath(projectRoot, record.featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(record, null, 2) + '\n', 'utf8');
}

export async function runKitElicit(
  input: { featureId: string; drafts?: Drafts; proposal?: { questions: unknown[]; basis: string[] } },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const { featureId } = input;
  const idCheck = validateFeatureId(featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const stacksRes = await readQuestionStacks(projectRoot);
  if (!stacksRes.ok) return { ok: false, error: stacksRes.error.message };
  const loaded = await loadElicitationRecord(projectRoot, featureId);
  if (!loaded.ok) return { ok: false, error: `${loaded.error.message} (nothing asked, nothing saved)` };

  // v2: if a proposal is provided, save it as a v2 record
  if (input.proposal) {
    const { emptyRecordV2 } = await import('@agentic-sdlc-kit/core');
    const { validateProposal } = await import('@agentic-sdlc-kit/core');
    const questions = Array.isArray(input.proposal.questions) ? input.proposal.questions : [];
    const basis = Array.isArray(input.proposal.basis) ? input.proposal.basis : [];
    const validation = validateProposal(questions as any);
    if (!validation.ok) return { ok: false, error: `Invalid proposal: ${validation.reason}` };
    if (questions.length === 0 && basis.length === 0) {
      return { ok: false, error: 'Attestation requires non-empty basis' };
    }
    const v2Record = emptyRecordV2(featureId);
    v2Record.proposal = {
      proposedBy: { kind: 'agent', host: resolveHostName(ctx) },
      proposedAt: new Date().toISOString(),
      questions: questions as any,
      basis,
    };
    await saveAnswers(projectRoot, v2Record);
    return { ok: true, value: { featureId, status: 'proposal-saved', questions: questions.length } };
  }

  // v2: if record has a proposal, use proposal questions
  const record = loaded.value;
  const isV2 = record.schemaVersion === 2 && record.proposal;
  const applicable = isV2
    ? (record.proposal!.questions as any[])
    : applicableQuestions(QUESTION_BANK, stacksRes.value);

  if (input.drafts === undefined && !isV2) {
    const needed = draftsNeeded(featureId, applicable as any, record);
    if (needed !== null) return needed;
  }
  const drafted = isV2
    ? { ok: true as const, record }
    : withDrafts(record, input.drafts ?? {});
  if (!drafted.ok) return { ok: false, error: `${drafted.error} (nothing asked, nothing saved)` };
  if (drafted.record !== loaded.value) await saveAnswers(projectRoot, drafted.record);
  const notice = isV2 ? null : draftNotice(drafted.record, Object.keys(input.drafts ?? {}));
  return withNotice(await askQuestions({ featureId, applicable: applicable as any, notice }, drafted.record, ctx, projectRoot), notice);
}

interface Asking {
  readonly featureId: string;
  readonly applicable: readonly Question[];
  /** What was filled in for the user. The first question of a call shows it. */
  readonly notice: string | null;
}

/** The host calls again with each answer, so every pass saves one step and asks for the next. */
async function askQuestions(
  asking: Asking,
  start: ElicitationRecord,
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const { featureId, applicable } = asking;
  let record = start;
  const answeringOptional = ctx.inputResponses?.[optionalKey(featureId)] !== undefined;
  if (gateStatus(applicable, record).open && !answeringOptional) {
    return { ok: true, value: { featureId, status: 'no-pending-questions' } };
  }
  for (let step = nextStep(featureId, applicable, record); step; step = nextStep(featureId, applicable, record)) {
    const asked = await askStep(ctx, shown(step, asking, ctx), featureId, projectRoot);
    if (asked === null) break;
    if (asked.kind === 'return') return withProgress(asked.result, featureId, applicable, record);
    const saved = recordStep(record, step, asked.content);
    if (!saved.ok) return { ok: false, error: `${saved.error} (earlier answers are saved)` };
    record = saved.record;
    await saveAnswers(projectRoot, record);
    if (!step.required) break;
  }
  const left = gateStatus(applicable, record).missingBlocking;
  const next = left.length === 0 ? {} : { remaining: left, next: `Call kit_elicit for ${featureId} again now to go on.` };
  return { ok: true, value: { featureId, answered: record.answers.length, host: resolveHostName(ctx), ...next } };
}

function shown(step: ElicitStep, { notice }: Asking, ctx: ToolContextLike): ElicitStep {
  return notice === null || (ctx.round ?? 0) > 0 ? step : { ...step, message: `${step.message}\n\n${notice}` };
}

/** Repeats the notice in the result, for a host that showed no question. */
function withNotice(result: ApprovalToolResult, notice: string | null): ApprovalToolResult {
  if (notice === null || 'inputRequired' in result) return result;
  if ('needsHuman' in result) return { ...result, notice };
  return result.ok ? { ok: true, value: { ...(result.value as object), notice } } : result;
}

/** Asks one step, or null when this tool call has put as many questions to the user as a host allows. */
async function askStep(
  ctx: ToolContextLike,
  step: ElicitStep,
  featureId: string,
  projectRoot: string,
): Promise<Awaited<ReturnType<typeof requestApproval>> | null> {
  const answering = ctx.inputResponses?.[step.key] !== undefined;
  if (!answering && (ctx.round ?? 0) >= QUESTIONS_PER_CALL) return null;
  return requestApproval(ctx, stepSpec(featureId, step, projectRoot), projectRoot);
}

/** What is saved so far, so a stop half way loses nothing and the caller knows what is left. */
function withProgress(
  result: ApprovalToolResult,
  featureId: string,
  applicable: readonly Question[],
  record: ElicitationRecord,
): ApprovalToolResult {
  if (!('needsHuman' in result)) return result;
  const { open, missingBlocking } = gateStatus(applicable, record);
  if (open) return { ok: true, value: { featureId, answered: record.answers.length } };
  return { ...result, answered: record.answers.length, remaining: missingBlocking };
}

export async function runKitAcceptChanges(
  input: { featureId: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const host = resolveHostName(ctx);
  const preview = await acceptFeatureChanges({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host },
    preview: true,
  });
  if (!preview.ok) return { ok: false, error: preview.error.message };
  const previewLines: string[] = [];
  if (preview.value.criteria !== null) previewLines.push(...preview.value.criteria.report);
  if (preview.value.controlPlane !== null && !preview.value.controlPlane.noOp) {
    previewLines.push(`Control pins drift: ${preview.value.controlPlane.changed.join(', ')}`);
  }
  const decision = await requestDecision(
    ctx,
    {
      operation: 'accept-changes',
      argv: ['accept-changes', input.featureId],
      summary: `Accept changes for ${input.featureId}?\n${previewLines.join('\n') || 'No drift detected.'}`,
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
  const acceptedCriteria = await acceptCriteriaChanges({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host },
    authorization: {
      mechanism: 'mcp-elicitation',
      trustLevel: 'host-attested',
      requestId: decision.requestId,
      outcome: 'accept',
    },
  });
  if (!acceptedCriteria.ok) return { ok: false, error: acceptedCriteria.error.message };
  const acceptedControl = await acceptControlPins({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host },
  });
  if (!acceptedControl.ok) return { ok: false, error: acceptedControl.error.message };
  return {
    ok: true,
    value: {
      ...acceptedCriteria.value,
      controlPlane: acceptedControl.value,
    },
  };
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
      route: typedRoute(['review', input.runId, 'resolve', input.findingId, '--waive', '--reason', '<your reason>']),
      form: {
        message: msg,
        requestedSchema: {
          type: 'object',
          properties: {
            waiverReason: { type: 'string', title: 'Waiver reason' },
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
