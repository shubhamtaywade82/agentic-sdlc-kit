// In-session human approval bridge (ADR-0060).
// Clarification answers, criteria changes, Red exceptions and review waivers. The asking itself is in
// elicitation-bridge.ts.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  acceptanceBlockers,
  acceptFeatureChanges,
  answeredByUser,
  applicableQuestions,
  AUTOMATIC_APPROVER,
  computeActionDigest,
  elicitationRecordPath,
  escapeControls,
  gateStatus,
  isRiskQuestion,
  loadElicitationRecord,
  loadFeatureRunState,
  loadReviewRunState,
  ownTask,
  QUESTION_BANK,
  readQuestionStacks,
  recordAnswer,
  recordRedException,
  redExceptionBlockers,
  resolveReviewFinding,
  typedRoute,
  validateFeatureId,
  waiverBlockers,
  type AutomaticBasisInput,
  type ElicitationRecord,
  type Question,
} from '@agentic-sdlc-kit/core';
import type { ClarificationQuestion } from '@agentic-sdlc-kit/contracts';
import {
  requestApproval,
  resolveHostName,
  type ApprovalToolResult,
  type PromptSpec,
  type ToolContextLike,
} from './elicitation-bridge.js';
import {
  automaticDecision,
  automaticReport,
  decideOrAsk,
  decidingActor,
  declinedKey,
} from './automatic-bridge.js';
import { draftNotice } from '../notices.js';
import {
  applyUnasked,
  choiceFields,
  choiceQuestion,
  EVERY_FEATURE,
  readPick,
  recommendationFor,
  requiredFields,
  suggested,
  unaskedNotice,
  type Recommendations,
} from './clarification-choices.js';
import { draftsNeeded, withDrafts, type Drafts } from './elicit-drafts.js';

export type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';
export {
  runKitAdminAction,
  runKitElicitExempt,
  runKitLessonDecide,
  runKitTuneDecide,
} from './extra-approval-tools.js';
export { runKitSubmitApproval } from './relayed-answers.js';

type ApplicableQuestion = Question | ClarificationQuestion;

function questionWhy(q: ApplicableQuestion): string {
  return 'why' in q ? q.why : q.rationale;
}

/** Hosts cut long field titles, so a form with one question carries it in its message instead. */
function fieldText(q: ApplicableQuestion, required: boolean): { title: string; description?: string } {
  return required ? { title: 'Your answer' } : { title: q.prompt, description: questionWhy(q) };
}

// A host may stop a tool call that keeps asking: the MCP client SDK gives up after 10 rounds.
const QUESTIONS_PER_CALL = 9;

interface ElicitStep {
  readonly key: string;
  readonly message: string;
  readonly questions: readonly ApplicableQuestion[];
  readonly required: boolean;
}

/** One blocking question per form, in bank order; the optional ones share a last form. */
function nextStep(featureId: string, applicable: readonly ApplicableQuestion[], record: ElicitationRecord): ElicitStep | null {
  const missing = new Set(gateStatus(applicable, record).missingBlocking);
  const blocking = applicable.filter((q) => q.blocking && (missing.has(q.id) || answeredByUser(record, q.id)));
  const index = blocking.findIndex((q) => missing.has(q.id));
  const q = blocking[index];
  if (q !== undefined) {
    const message = `${featureId}, question ${index + 1} of ${blocking.length}: ${q.prompt} ${questionWhy(q)}`;
    return { key: `elicit:${featureId}:${q.id}`, message, questions: [q], required: true };
  }
  const answered = new Set(record.answers.map((a) => a.questionId));
  const optional = applicable.filter((o) => !o.blocking && !answered.has(o.id));
  if (optional.length === 0) return null;
  const message = `${featureId}: the required questions are done. These are optional, so leave blank what you do not know yet.`;
  return { key: optionalKey(featureId), message, questions: optional, required: false };
}

const optionalKey = (featureId: string): string => `elicit:${featureId}:optional`;

function stepSpec(
  featureId: string,
  step: ElicitStep,
  projectRoot: string,
  recommendations: Recommendations,
): PromptSpec {
  const first = step.questions[0]!;
  const recommended = (q: ApplicableQuestion): string | null => recommendationFor(q, recommendations);
  const example = `${first.id}=${recommended(first) ?? first.options[0] ?? '<your answer>'}`;
  const ids = step.questions.map((q) => q.id);
  const required = step.required ? step.questions.flatMap((q) => requiredFields(q, recommended(q))) : [];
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
        properties: Object.assign(
          {},
          ...step.questions.map((q) => choiceFields(q, fieldText(q, step.required), recommended(q))),
        ),
        ...(required.length > 0 ? { required } : {}),
      },
    },
    questions: step.questions.map((q) => choiceQuestion(q, questionWhy(q), step.required, recommended(q))),
    requiredConfirmPhrase: null,
    actionDigest: computeActionDigest(['elicit', featureId, ...ids], projectRoot),
  };
}

/** A proposal's questions are the agent's own; only a legacy record is answered against the bank. */
function questionBank(record: ElicitationRecord): Parameters<typeof recordAnswer>[1] {
  return record.schemaVersion === 2 && record.proposal ? record.proposal.questions : QUESTION_BANK;
}

type Recorded =
  | { ok: true; record: ElicitationRecord; unaskedFor?: 'feature' | 'session' }
  | { ok: false; error: string };

function recordStep(
  record: ElicitationRecord,
  step: ElicitStep,
  content: Record<string, unknown>,
  relayedBy: string | undefined,
  recommendations: Recommendations,
): Recorded {
  let current = record;
  let unaskedFor: 'feature' | 'session' | undefined;
  for (const q of step.questions) {
    const picked = readPick(q, content, recommendationFor(q, recommendations));
    if (picked.kind === 'none') continue;
    if (picked.kind === 'error') return { ok: false, error: picked.error };
    const bank = questionBank(record);
    const { value, fromRecommendation } = picked;
    const res = recordAnswer(current, bank, q.id, value, 'user', new Date(), relayedBy, fromRecommendation);
    if (!res.ok) return { ok: false, error: `Invalid answer for '${q.id}': ${JSON.stringify(res.error)}` };
    current = res.record;
    if (unaskedFor !== 'session') unaskedFor = picked.unaskedFor ?? unaskedFor;
  }
  if (step.required && current === record) return { ok: false, error: `No answer for '${step.questions[0]!.id}'` };
  return { ok: true, record: current, ...(unaskedFor ? { unaskedFor } : {}) };
}

async function saveAnswers(projectRoot: string, record: ElicitationRecord): Promise<void> {
  const file = elicitationRecordPath(projectRoot, record.featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(record, null, 2) + '\n', 'utf8');
}

export async function runKitElicit(
  input: { featureId: string; drafts?: Drafts; proposal?: { questions: unknown[]; basis: string[] }; recommendations?: Readonly<Record<string, string>> },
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
    const questions = Array.isArray(input.proposal.questions) ? input.proposal.questions as { id: string; prompt: string; options: string[]; blocking: boolean; rationale: string; evidence: string[]; riskTags?: ('schema' | 'auth' | 'production' | 'data-sensitivity')[]; proposedAnswer?: string }[] : [];
    const basis = Array.isArray(input.proposal.basis) ? input.proposal.basis : [];
    const validation = validateProposal(questions as unknown as Parameters<typeof validateProposal>[0]);
    if (!validation.ok) return { ok: false, error: `Invalid proposal: ${validation.reason}` };
    if (questions.length === 0 && basis.length === 0) {
      return { ok: false, error: 'Attestation requires non-empty basis' };
    }
    const v2Record = emptyRecordV2(featureId);
    v2Record.proposal = {
      proposedBy: { kind: 'agent', host: resolveHostName(ctx) },
      proposedAt: new Date().toISOString(),
      questions: questions as never,
      basis,
    };
    await saveAnswers(projectRoot, v2Record);
    return { ok: true, value: { featureId, status: 'proposal-saved', questions: questions.length } };
  }

  // v2: if record has a proposal, use proposal questions
  const record = loaded.value;
  const isV2 = record.schemaVersion === 2 && record.proposal;
  const applicable: readonly ApplicableQuestion[] = isV2
    ? record.proposal!.questions
    : applicableQuestions(QUESTION_BANK, stacksRes.value);

  if (input.drafts === undefined && !isV2) {
    const needed = draftsNeeded(featureId, applicable as never, record);
    if (needed !== null) return needed;
  }
  const drafted = isV2
    ? { ok: true as const, record }
    : withDrafts(record, input.drafts ?? {});
  if (!drafted.ok) return { ok: false, error: `${drafted.error} (nothing asked, nothing saved)` };
  if (drafted.record !== loaded.value) await saveAnswers(projectRoot, drafted.record);
  const notice = isV2 ? null : draftNotice(drafted.record, Object.keys(input.drafts ?? {}));
  const recommendations = input.recommendations ?? {};
  // The drafts are saved now, so an answer the assistant passes on repeats the call without them.
  const again: ToolContextLike = {
    ...ctx,
    call: { name: 'kit_elicit', args: { featureId, drafts: {}, recommendations } },
  };
  const asking = { featureId, applicable, notice, recommendations };
  const result = await askQuestions(asking, drafted.record, again, projectRoot);
  const saved = await loadElicitationRecord(projectRoot, featureId);
  const notices = [notice, saved.ok ? unaskedNotice(saved.value) : null].filter((n) => n !== null);
  return withNotice(result, notices.length > 0 ? notices.join('\n\n') : null);
}

interface Asking {
  readonly featureId: string;
  readonly applicable: readonly ApplicableQuestion[];
  /** What was filled in for the user. The first question of a call shows it. */
  readonly notice: string | null;
  /** The answer the assistant would pick, by question id. Recorded only when the user picks it. */
  readonly recommendations: Recommendations;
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
    const taken = takeRecommendations(ctx, asking, step, record);
    if (taken !== record) {
      record = taken;
      await saveAnswers(projectRoot, record);
      continue;
    }
    const asked = await askStep(ctx, shown(step, asking, ctx), asking, projectRoot);
    if (asked === null) break;
    if (asked.kind === 'return') return withProgress(asked.result, featureId, applicable, record);
    const relayedBy = ctx.relayed === true ? resolveHostName(ctx) : undefined;
    const saved = recordStep(record, step, asked.content, relayedBy, asking.recommendations);
    if (!saved.ok) return { ok: false, error: `${saved.error} (earlier answers are saved)` };
    record = saved.record;
    await saveAnswers(projectRoot, record);
    if (saved.unaskedFor !== undefined) {
      const scope = saved.unaskedFor === 'session' ? EVERY_FEATURE : featureId;
      ctx.unasked?.set(scope, relayedBy === undefined ? {} : { relayedBy });
    }
    if (!step.required) break;
  }
  const left = gateStatus(applicable, record).missingBlocking;
  const next = left.length === 0 ? {} : { remaining: left, next: `Call kit_elicit for ${featureId} again now to go on.` };
  return { ok: true, value: { featureId, answered: record.answers.length, host: resolveHostName(ctx), ...next } };
}

/** The record after "don't ask again": the recommendations for this step, unless the user is answering it. */
function takeRecommendations(
  ctx: ToolContextLike,
  { featureId, recommendations }: Asking,
  step: ElicitStep,
  record: ElicitationRecord,
): ElicitationRecord {
  if (ctx.inputResponses?.[step.key] !== undefined) return record;
  const chosen = ctx.unasked?.get(featureId) ?? ctx.unasked?.get(EVERY_FEATURE);
  if (chosen === undefined) return record;
  return applyUnasked(record, questionBank(record), step.questions, recommendations, chosen.relayedBy);
}

const STILL_ASKED = 'Kit still asks this: questions about auth, production, the schema or data are always asked.';

function shown(step: ElicitStep, { featureId, notice, recommendations }: Asking, ctx: ToolContextLike): ElicitStep {
  const picks = step.questions.flatMap((q) => {
    const value = suggested(q, recommendations);
    return value === undefined ? [] : [`Recommended: ${escapeControls(value)}`];
  });
  const optedOut = ctx.unasked?.has(featureId) === true || ctx.unasked?.has(EVERY_FEATURE) === true;
  const why = optedOut && step.questions.some(isRiskQuestion) ? [STILL_ASKED] : [];
  const extra = [...picks, ...why, ...(notice === null || (ctx.round ?? 0) > 0 ? [] : [notice])];
  return extra.length === 0 ? step : { ...step, message: [step.message, ...extra].join('\n\n') };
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
  { featureId, recommendations }: Asking,
  projectRoot: string,
): Promise<Awaited<ReturnType<typeof requestApproval>> | null> {
  const answering = ctx.inputResponses?.[step.key] !== undefined;
  if (!answering && (ctx.round ?? 0) >= QUESTIONS_PER_CALL) return null;
  return requestApproval(ctx, stepSpec(featureId, step, projectRoot, recommendations));
}

/** What is saved so far, so a stop half way loses nothing and the caller knows what is left. */
function withProgress(
  result: ApprovalToolResult,
  featureId: string,
  applicable: readonly ApplicableQuestion[],
  record: ElicitationRecord,
): ApprovalToolResult {
  if (!('needsHuman' in result)) return result;
  const { open, missingBlocking } = gateStatus(applicable, record);
  if (open) return { ok: true, value: { featureId, answered: record.answers.length } };
  return { ...result, answered: record.answers.length, remaining: missingBlocking };
}

export async function runKitAcceptChanges(
  input: { featureId: string; basis?: AutomaticBasisInput },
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
  const decision = await decideOrAsk(
    ctx,
    {
      operation: 'accept-changes',
      target: input.featureId,
      basis: input.basis,
      blockers: () => acceptanceBlockers(projectRoot, input.featureId),
      argv: ['accept-changes', input.featureId],
      summary: `Accept changes for ${input.featureId}?\n${previewLines.join('\n') || 'No drift detected.'}`,
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
  // The same write as `kit accept-changes`: only the sides this feature has are moved.
  const accepted = await acceptFeatureChanges({
    projectRoot,
    featureId: input.featureId,
    actor: decidingActor(decision.authorization, host),
    authorization: decision.authorization,
  });
  if (!accepted.ok) return { ok: false, error: accepted.error.message };
  const value = { ...accepted.value.criteria, controlPlane: accepted.value.controlPlane };
  return { ok: true, value: { ...value, ...automaticReport(decision.authorization) } };
}

export async function runKitApproveRedException(
  input: { featureId: string; taskId: string; basis?: AutomaticBasisInput },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const run = await loadFeatureRunState(projectRoot, input.featureId);
  if (!run.ok) return { ok: false, error: run.error.message };
  const task = ownTask(run.value, input.taskId);
  if (task === undefined) {
    return { ok: false, error: `Unknown task '${escapeControls(input.taskId)}' in feature run ${input.featureId}` };
  }
  const target = `${input.featureId}/${input.taskId}`;
  const auto = await automaticDecision(
    ctx,
    { operation: 'approve-red-exception', target, basis: input.basis, blockers: () => redExceptionBlockers(task) },
    projectRoot,
  );
  if (auto.kind === 'return') return auto.result;
  if (auto.kind === 'automatic') {
    const by = { approvedBy: AUTOMATIC_APPROVER, reason: auto.authorization.reason };
    return saveRedException(input, by, auto.authorization, ctx, projectRoot);
  }
  const msg = `Approve a Red exception for ${input.featureId}/${escapeControls(input.taskId)}?`;
  const asked = await requestApproval(ctx, redExceptionSpec(input, withNote(msg, auto.note), projectRoot));
  if (asked.kind === 'return') return asked.result;
  const approvedBy = String(asked.content.approvedBy ?? '').trim();
  const reason = String(asked.content.reason ?? '').trim();
  if (!approvedBy || !reason) return { needsHuman: true, reason: 'elicitation response was incomplete' };
  return saveRedException(input, { approvedBy, reason }, asked.authorization, ctx, projectRoot);
}

const withNote = (message: string, note: string | null): string => (note === null ? message : `${message}\n\n${note}`);

function redExceptionSpec(
  input: { featureId: string; taskId: string },
  message: string,
  projectRoot: string,
): PromptSpec {
  return {
    key: `red-exception:${input.featureId}:${input.taskId}`,
    operation: 'approve-red-exception',
    summary: message,
    declinedKey: declinedKey('approve-red-exception', `${input.featureId}/${input.taskId}`),
    route: typedRoute(['red-exception', input.featureId, input.taskId, '--by', '<your name>', '--reason', '<your reason>']),
    form: {
      message,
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
  };
}

async function saveRedException(
  { featureId, taskId }: { featureId: string; taskId: string },
  by: { approvedBy: string; reason: string },
  authorization: Parameters<typeof recordRedException>[0]['authorization'] & { trustLevel: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const actor = decidingActor(authorization, resolveHostName(ctx));
  const res = await recordRedException({ projectRoot, featureId, taskId, ...by, actor, authorization });
  if (!res.ok) return { ok: false, error: res.error.message };
  return { ok: true, value: { featureId, taskId, ...automaticReport(authorization) } };
}

export async function runKitReviewWaive(
  input: { runId: string; findingId: string; basis?: AutomaticBasisInput },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.runId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  const target = `${input.runId}/${input.findingId}`;
  const auto = await automaticDecision(
    ctx,
    { operation: 'review-waive', target, basis: input.basis, blockers: () => reviewBlockers(input, projectRoot) },
    projectRoot,
  );
  if (auto.kind === 'return') return auto.result;
  if (auto.kind === 'automatic') {
    return saveWaiver(input, auto.authorization.reason, auto.authorization, ctx, projectRoot);
  }
  const msg = `Waive review finding ${escapeControls(input.findingId)} in run ${escapeControls(input.runId)}?`;
  const asked = await requestApproval(ctx, waiverSpec(input, withNote(msg, auto.note), projectRoot));
  if (asked.kind === 'return') return asked.result;
  const waiverReason = String(asked.content.waiverReason ?? '').trim();
  if (!waiverReason) return { needsHuman: true, reason: 'elicitation response was incomplete' };
  return saveWaiver(input, waiverReason, asked.authorization, ctx, projectRoot);
}

async function reviewBlockers(
  { runId, findingId }: { runId: string; findingId: string },
  projectRoot: string,
): Promise<string[]> {
  const run = await loadReviewRunState(projectRoot, runId);
  return run.ok ? waiverBlockers(projectRoot, run.value, findingId) : ['the review run could not be read'];
}

function waiverSpec(
  input: { runId: string; findingId: string },
  message: string,
  projectRoot: string,
): PromptSpec {
  return {
    key: `review-waive:${input.runId}:${input.findingId}`,
    operation: 'review-waive',
    summary: message,
    declinedKey: declinedKey('review-waive', `${input.runId}/${input.findingId}`),
    route: typedRoute(['review', input.runId, 'resolve', input.findingId, '--waive', '--reason', '<your reason>']),
    form: {
      message,
      requestedSchema: {
        type: 'object',
        properties: { waiverReason: { type: 'string', title: 'Waiver reason' } },
        required: ['waiverReason'],
      },
    },
    questions: [{ id: 'waiverReason', prompt: 'Waiver reason', why: 'Audited waiver rationale', options: [], required: true }],
    requiredConfirmPhrase: null,
    actionDigest: computeActionDigest(['review-waive', input.runId, input.findingId], projectRoot),
  };
}

async function saveWaiver(
  { runId, findingId }: { runId: string; findingId: string },
  waiverReason: string,
  authorization: Parameters<typeof resolveReviewFinding>[0]['authorization'] & { trustLevel: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const actor = decidingActor(authorization, resolveHostName(ctx));
  const res = await resolveReviewFinding({
    projectRoot,
    runId,
    findingId,
    disposition: 'waived',
    waiverReason,
    actor,
    authorization,
  });
  if (!res.ok) return { ok: false, error: res.error.message };
  return { ok: true, value: { runId, findingId, ...automaticReport(authorization) } };
}
