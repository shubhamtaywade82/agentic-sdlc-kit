// packages/cli/src/application/agent-tools/human-approval-tools.ts
//
// Workstream B: in-session human approval bridge. Each tool uses MCP elicitation
// to collect a real human decision inside the current Claude session, then invokes
// the existing core operation with a human-attributed actor. The agent never
// supplies approval fields: the input schemas are intentionally narrow, and the
// approval is recorded only after an affirmative elicitation response.

import { randomUUID } from 'node:crypto';
import {
  applicableQuestions,
  acceptCriteriaChanges,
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
} from '@agentic-sdlc-kit/core';

interface ElicitForm {
  readonly message: string;
  readonly requestedSchema: {
    readonly type: 'object';
    readonly properties: Record<string, unknown>;
    readonly required?: readonly string[];
  };
}

interface ElicitResponse {
  readonly action: 'accept' | 'decline' | 'cancel';
  readonly content?: Record<string, unknown>;
}

interface ToolContextLike {
  readonly mcpReq?: { readonly elicitInput?: (params: unknown) => Promise<unknown> };
}

export type ApprovalToolResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: string }
  | { readonly needsHuman: true; readonly reason: string };

function needsHuman(reason: string): ApprovalToolResult {
  return { needsHuman: true, reason };
}

function fail(error: string): ApprovalToolResult {
  return { ok: false, error };
}

async function elicit(ctx: ToolContextLike, form: ElicitForm): Promise<ElicitResponse | null> {
  const fn = ctx.mcpReq?.elicitInput;
  if (typeof fn !== 'function') return null;
  try {
    const raw = await fn(form);
    return raw as ElicitResponse | null;
  } catch {
    return null;
  }
}

export async function runKitElicit(input: { featureId: string }, ctx: ToolContextLike, projectRoot: string): Promise<ApprovalToolResult> {
  // The id names the record's directory, so it is refused before anything is asked or written.
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return fail(idCheck.error.message);
  const stacksRes = await readQuestionStacks(projectRoot);
  if (!stacksRes.ok) return fail(stacksRes.error.message);
  const applicable = applicableQuestions(QUESTION_BANK, stacksRes.value);
  // KIT-029: load or create the record; a corrupt or unreadable one is refused, never overwritten.
  const loaded = await loadElicitationRecord(projectRoot, input.featureId);
  if (!loaded.ok) return fail(`${loaded.error.message} (nothing asked, nothing saved)`);
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const file = elicitationRecordPath(projectRoot, input.featureId);
  const record = loaded.value;
  const gate = gateStatus(applicable, record);
  const missing = applicable.filter((q) => gate.missingBlocking.includes(q.id));
  if (missing.length === 0) {
    return { ok: true, value: { featureId: input.featureId, status: 'no-pending-questions' } };
  }

  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const q of missing) {
    properties[q.id] = { type: 'string', title: q.prompt, description: q.why };
    required.push(q.id);
  }
  const response = await elicit(ctx, {
    message: `Answer the clarification questions for ${input.featureId}`,
    requestedSchema: { type: 'object', properties, required },
  });
  if (response === null) return needsHuman('elicitation is not supported by this client');
  if (response.action !== 'accept' || !response.content) return needsHuman('elicitation was declined or cancelled');

  await fs.mkdir(path.dirname(file), { recursive: true });
  let current = record;
  for (const q of missing) {
    const value = response.content[q.id];
    if (typeof value !== 'string' || value.trim() === '') continue;
    const res = recordAnswer(current, QUESTION_BANK, q.id, value, 'user', new Date());
    if (res.ok) current = res.record;
  }
  await fs.writeFile(file, JSON.stringify(current, null, 2) + '\n', 'utf8');
  return { ok: true, value: { featureId: input.featureId, answered: current.answers.length } };
}

export async function runKitAcceptChanges(input: { featureId: string }, ctx: ToolContextLike, projectRoot: string): Promise<ApprovalToolResult> {
  // Preview first
  const preview = await acceptCriteriaChanges({ projectRoot, featureId: input.featureId, actor: { kind: 'human', host: 'claude-code' }, preview: true });
  if (!preview.ok) return fail(preview.error.message);
  const report = preview.value.report;
  const response = await elicit(ctx, {
    message: `Accept criteria changes for ${input.featureId}?\n${report.join('\n')}`,
    requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean', title: 'Accept these changes' } }, required: ['confirm'] },
  });
  if (response === null) return needsHuman('elicitation is not supported by this client');
  if (response.action !== 'accept' || response.content?.confirm !== true) return needsHuman('elicitation was declined or cancelled');
  const requestId = randomUUID();
  const accepted = await acceptCriteriaChanges({
    projectRoot,
    featureId: input.featureId,
    actor: { kind: 'human', host: 'claude-code' },
    authorization: { mechanism: 'mcp-elicitation', trustLevel: 'host-attested', requestId, outcome: 'accept' },
  });
  if (!accepted.ok) return fail(accepted.error.message);
  return { ok: true, value: accepted.value };
}

export async function runKitApproveRedException(input: { featureId: string; taskId: string }, ctx: ToolContextLike, projectRoot: string): Promise<ApprovalToolResult> {
  // Refused before the human is asked: the write path throws on an id it cannot turn into a file path, after the answer.
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return fail(idCheck.error.message);
  // A task the run does not have can never take the exception, so the human is not asked about it.
  const run = await loadFeatureRunState(projectRoot, input.featureId);
  if (!run.ok) return fail(run.error.message);
  if (ownTask(run.value, input.taskId) === undefined) {
    return fail(`Unknown task '${escapeControls(input.taskId)}' in feature run ${input.featureId}`);
  }
  const response = await elicit(ctx, redExceptionForm(input));
  if (response === null) return needsHuman('elicitation is not supported by this client');
  if (response.action !== 'accept' || !response.content) return needsHuman('elicitation was declined or cancelled');
  const approvedBy = String(response.content.approvedBy ?? '').trim();
  const reason = String(response.content.reason ?? '').trim();
  if (!approvedBy || !reason) return needsHuman('elicitation response was incomplete');
  const requestId = randomUUID();
  const res = await recordRedException({
    projectRoot,
    featureId: input.featureId,
    taskId: input.taskId,
    approvedBy,
    reason,
    actor: { kind: 'human', host: 'claude-code' },
    authorization: { mechanism: 'mcp-elicitation', trustLevel: 'host-attested', requestId, outcome: 'accept' },
  });
  if (!res.ok) return fail(res.error.message);
  return { ok: true, value: { featureId: input.featureId, taskId: input.taskId } };
}

/** The Red-exception question. The task id is spelled out: nothing checks it before the human reads it. */
function redExceptionForm(input: { featureId: string; taskId: string }): ElicitForm {
  return {
    message: `Approve a Red exception for ${input.featureId}/${escapeControls(input.taskId)}?`,
    requestedSchema: {
      type: 'object',
      properties: {
        approvedBy: { type: 'string', title: 'Approver' },
        reason: { type: 'string', title: 'Reason' },
      },
      required: ['approvedBy', 'reason'],
    },
  };
}

export async function runKitReviewWaive(input: { runId: string; findingId: string }, ctx: ToolContextLike, projectRoot: string): Promise<ApprovalToolResult> {
  // Refused before the human is asked: the review store refuses this run id anyway, so the answer could not be used.
  const idCheck = validateFeatureId(input.runId);
  if (!idCheck.ok) return fail(idCheck.error.message);
  const response = await elicit(ctx, {
    message: `Waive review finding ${escapeControls(input.findingId)} in run ${escapeControls(input.runId)}?`,
    requestedSchema: {
      type: 'object',
      properties: { waiverReason: { type: 'string', title: 'Waiver reason' } },
      required: ['waiverReason'],
    },
  });
  if (response === null) return needsHuman('elicitation is not supported by this client');
  if (response.action !== 'accept' || !response.content) return needsHuman('elicitation was declined or cancelled');
  const waiverReason = String(response.content.waiverReason ?? '').trim();
  if (!waiverReason) return needsHuman('elicitation response was incomplete');
  const requestId = randomUUID();
  const res = await resolveReviewFinding({
    projectRoot,
    runId: input.runId,
    findingId: input.findingId,
    disposition: 'waived',
    waiverReason,
    actor: { kind: 'human', host: 'claude-code' },
    authorization: { mechanism: 'mcp-elicitation', trustLevel: 'host-attested', requestId, outcome: 'accept' },
  });
  if (!res.ok) return fail(res.error.message);
  return { ok: true, value: { runId: input.runId, findingId: input.findingId } };
}

