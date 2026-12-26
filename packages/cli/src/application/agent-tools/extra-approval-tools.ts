// Additional human-only MCP tools & opt-in native-question relay (ADR-0060).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { LessonStatus } from '@agentic-sdlc-kit/contracts';
import {
  computeActionDigest,
  consumePendingApproval,
  decideTuningProposal,
  elicitationRecordPath,
  exemptionPath,
  isAgentRelayedAllowed,
  kitUserConfigDir,
  loadElicitationRecord,
  QUESTION_BANK,
  recordAnswer,
  REQUIRED_CONFIRM_PHRASES,
  rotateVerdictKey,
  transitionLesson,
  validateFeatureId,
  verdictKeyPath,
} from '@agentic-sdlc-kit/core';
import { bootstrapCommand } from '../../commands/bootstrap.js';
import { configCommand } from '../../commands/config.js';
import { modProfileCommand } from '../../commands/mod-profile.js';
import type { Command, CommandResult } from '../../commands/types.js';
import {
  AGENT_RELAY_OPS,
  findActiveGrant,
  recordScopeGrant,
  requestApproval,
  resolveHostName,
  type ApprovalToolResult,
  type ToolContextLike,
} from './elicitation-bridge.js';

const SCOPE_FIELD = { type: 'string', title: 'Approval scope', enum: ['once', 'session', 'always'] };

async function runCliCapture(
  cmd: Command,
  argv: string[],
  cwd: string,
): Promise<ApprovalToolResult> {
  const out: string[] = [];
  const err: string[] = [];
  const r: CommandResult = await cmd.run({ argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s) });
  return r.exitCode === 0
    ? { ok: true, value: { stdout: out.join(''), stderr: err.join('') } }
    : { ok: false, error: (err.join('') || r.message || `exit ${r.exitCode}`).trim() };
}

async function confirmHighImpact(
  op: string,
  summary: string,
  args: string[],
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult | null> {
  if (await findActiveGrant(op, ctx, projectRoot)) return null;
  const phrase = REQUIRED_CONFIRM_PHRASES[op] ?? 'CONFIRM';
  const asked = await requestApproval(
    ctx,
    {
      key: `${op}:${computeActionDigest(args, projectRoot).slice(0, 8)}`,
      operation: op,
      summary: `${summary}\nType '${phrase}' to approve.`,
      form: {
        message: `${summary}\nType '${phrase}' to approve.`,
        requestedSchema: {
          type: 'object',
          properties: { confirmPhrase: { type: 'string', title: `Type ${phrase}` }, __approvalScope: SCOPE_FIELD },
          required: ['confirmPhrase'],
        },
      },
      questions: [{ id: 'confirmPhrase', prompt: `Type ${phrase} to confirm: ${summary}`, why: 'High-impact operation', options: [], required: true }],
      requiredConfirmPhrase: phrase,
      actionDigest: computeActionDigest(args, projectRoot),
    },
    projectRoot,
  );
  if (asked.kind === 'return') return asked.result;
  if (String(asked.content.confirmPhrase ?? '').trim() !== phrase) {
    return { ok: false, error: `confirmation phrase must be '${phrase}'` };
  }
  await recordScopeGrant(op, String(asked.content.__approvalScope ?? 'once'), ctx, projectRoot);
  return null;
}

export async function runKitElicitExempt(
  input: { featureId: string; reason: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  if (input.reason.trim().length < 5) return { ok: false, error: 'reason must be at least 5 characters' };
  const blocked = await confirmHighImpact(
    'elicit-exempt',
    `Exempt ${input.featureId} from clarification (${input.reason})`,
    ['elicit', input.featureId, '--exempt'],
    ctx,
    projectRoot,
  );
  if (blocked) return blocked;
  const file = exemptionPath(projectRoot, input.featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId: input.featureId, reason: input.reason.trim(), exemptedBy: 'human', host: resolveHostName(ctx), exemptedAt: new Date().toISOString() };
  try {
    await fs.writeFile(file, JSON.stringify(body, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return { ok: false, error: `${input.featureId} is already exempt` };
    throw err;
  }
  return { ok: true, value: body };
}

const LESSON_TARGET: Record<'activate' | 'encode' | 'reject', LessonStatus> = {
  activate: 'active',
  encode: 'encoded',
  reject: 'rejected',
};

export async function runKitLessonDecide(
  input: { lessonId: string; action: 'activate' | 'encode' | 'reject'; encodedRef?: string; reason?: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const op = `lesson:${input.action}`;
  const host = resolveHostName(ctx);
  if (!(await findActiveGrant(op, ctx, projectRoot))) {
    const asked = await requestApproval(
      ctx,
      {
        key: `${op}:${input.lessonId}`,
        operation: op,
        summary: `Run lesson ${input.action} on ${input.lessonId}?`,
        form: {
          message: `Run lesson ${input.action} on ${input.lessonId}?`,
          requestedSchema: {
            type: 'object',
            properties: { confirm: { type: 'boolean', title: 'Approve lesson transition' }, __approvalScope: SCOPE_FIELD },
            required: ['confirm'],
          },
        },
        questions: [{ id: 'confirm', prompt: `Approve lesson ${input.action} on ${input.lessonId}?`, why: 'ADR-0038 lesson transition', options: ['true', 'false'], required: true }],
        requiredConfirmPhrase: null,
        actionDigest: computeActionDigest(['lesson', input.action, input.lessonId], projectRoot),
      },
      projectRoot,
    );
    if (asked.kind === 'return') return asked.result;
    if (asked.content.confirm !== true) return { needsHuman: true, reason: 'elicitation was declined or cancelled' };
    await recordScopeGrant(op, String(asked.content.__approvalScope ?? 'once'), ctx, projectRoot);
  }
  const res = await transitionLesson(projectRoot, {
    id: input.lessonId,
    to: LESSON_TARGET[input.action],
    actor: { kind: 'human' },
    by: host,
    ...(input.encodedRef ? { encodedRef: input.encodedRef } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  });
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

const TUNE_TARGET: Record<'apply' | 'reject' | 'keep' | 'revert', 'applied' | 'rejected' | 'kept' | 'reverted'> = {
  apply: 'applied',
  reject: 'rejected',
  keep: 'kept',
  revert: 'reverted',
};

export async function runKitTuneDecide(
  input: { proposalId: string; action: 'apply' | 'reject' | 'keep' | 'revert'; ref?: string; reason?: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const op = `tune:${input.action}`;
  const host = resolveHostName(ctx);
  if (!(await findActiveGrant(op, ctx, projectRoot))) {
    const asked = await requestApproval(
      ctx,
      {
        key: `${op}:${input.proposalId}`,
        operation: op,
        summary: `Run tune ${input.action} on ${input.proposalId}?`,
        form: {
          message: `Run tune ${input.action} on ${input.proposalId}?`,
          requestedSchema: {
            type: 'object',
            properties: { confirm: { type: 'boolean', title: 'Approve tuning transition' }, __approvalScope: SCOPE_FIELD },
            required: ['confirm'],
          },
        },
        questions: [{ id: 'confirm', prompt: `Approve tune ${input.action} on ${input.proposalId}?`, why: 'ADR-0039 tuning transition', options: ['true', 'false'], required: true }],
        requiredConfirmPhrase: null,
        actionDigest: computeActionDigest(['tune', input.action, input.proposalId], projectRoot),
      },
      projectRoot,
    );
    if (asked.kind === 'return') return asked.result;
    if (asked.content.confirm !== true) return { needsHuman: true, reason: 'elicitation was declined or cancelled' };
    await recordScopeGrant(op, String(asked.content.__approvalScope ?? 'once'), ctx, projectRoot);
  }
  const res = await decideTuningProposal({
    projectRoot,
    id: input.proposalId,
    to: TUNE_TARGET[input.action],
    actor: { kind: 'human' },
    by: host,
    ...(input.ref ? { ref: input.ref } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  });
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

export async function runKitAdminAction(
  input: { action: 'verdict-key-rotate' | 'bootstrap' | 'config-init' | 'mod-profile'; args?: string[] },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  if (input.action === 'verdict-key-rotate') {
    const blocked = await confirmHighImpact('verdict-key-rotate', 'Run kit verdict-key-rotate', ['verdict-key-rotate', 'rotate'], ctx, projectRoot);
    if (blocked) return blocked;
    const configDir = kitUserConfigDir();
    const keyId = rotateVerdictKey(configDir);
    return { ok: true, value: { keyId, path: verdictKeyPath(configDir), trusted: true } };
  }
  const extra = input.args ?? [];
  const argvMap = {
    bootstrap: { cmd: bootstrapCommand, argv: extra },
    'config-init': { cmd: configCommand, argv: ['init', ...extra] },
    'mod-profile': { cmd: modProfileCommand, argv: extra },
  } as const;
  const target = argvMap[input.action];
  const blocked = await confirmHighImpact(input.action, `Run kit ${input.action} ${extra.join(' ')}`.trim(), [input.action, ...target.argv], ctx, projectRoot);
  if (blocked) return blocked;
  return runCliCapture(target.cmd, [...target.argv], projectRoot);
}

export async function runKitSubmitApproval(
  input: {
    requestId: string;
    actionDigest: string;
    answers?: Record<string, string>;
    confirmPhrase?: string;
    scope?: 'once' | 'session';
  },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  if (AGENT_RELAY_OPS.length === 0) {
    return {
      ok: false,
      error:
        'agent-relayed approval is off, and allowAgentRelayed in .ai-kit/project.yml cannot switch it on (fail closed)',
    };
  }
  const consumed = await consumePendingApproval(projectRoot, {
    requestId: input.requestId,
    actionDigest: input.actionDigest,
    ...(input.confirmPhrase !== undefined ? { confirmPhrase: input.confirmPhrase } : {}),
  });
  if (!consumed.ok) return { ok: false, error: consumed.reason };
  const req = consumed.request;
  if (!isAgentRelayedAllowed(req.operation, AGENT_RELAY_OPS)) {
    return { ok: false, error: `${req.operation} is not open to agent-relayed approval` };
  }
  if (req.operation === 'elicit' && input.answers) {
    const featureId = req.featureId ?? req.summary.split(/\s+/).at(-1) ?? '';
    const loaded = await loadElicitationRecord(projectRoot, featureId);
    if (!loaded.ok) return { ok: false, error: loaded.error.message };
    let current = loaded.value;
    for (const [id, val] of Object.entries(input.answers)) {
      const res = recordAnswer(current, QUESTION_BANK, id, val, 'user', new Date());
      if (!res.ok) return { ok: false, error: `Invalid answer for '${id}': ${JSON.stringify(res.error)}` };
      current = res.record;
    }
    const file = elicitationRecordPath(projectRoot, featureId);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(current, null, 2) + '\n', 'utf8');
  }
  return {
    ok: true,
    value: {
      requestId: req.requestId,
      operation: req.operation,
      trustLevel: 'agent-relayed',
      host: resolveHostName(ctx),
    },
  };
}
