// Additional human-only MCP tools & opt-in native-question relay (ADR-0060).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { LessonStatus } from '@agentic-sdlc-kit/contracts';
import {
  accountConfigDir,
  consumePendingApproval,
  decideTuningProposal,
  elicitationRecordPath,
  exemptionPath,
  isAgentRelayedAllowed,
  loadElicitationRecord,
  NO_KEY_HOME,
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
import type { Decider } from '../human-only.js';
import { activationNotice } from '../notices.js';
import {
  AGENT_RELAY_OPS,
  requestDecision,
  resolveHostName,
  type ApprovalToolResult,
  type ToolContextLike,
} from './elicitation-bridge.js';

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

export async function runKitElicitExempt(
  input: { featureId: string; reason: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const idCheck = validateFeatureId(input.featureId);
  if (!idCheck.ok) return { ok: false, error: idCheck.error.message };
  if (input.reason.trim().length < 5) return { ok: false, error: 'reason must be at least 5 characters' };
  const decision = await requestDecision(
    ctx,
    {
      operation: 'elicit-exempt',
      argv: ['elicit', input.featureId, '--exempt', '--reason', input.reason],
      summary: `Exempt ${input.featureId} from clarification (${input.reason})`,
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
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

type LessonDecisionInput = {
  readonly lessonId: string;
  readonly action: 'activate' | 'encode' | 'reject';
  readonly encodedRef?: string;
  readonly reason?: string;
};

/** Asks the user before a lesson is marked encoded. Activating one, with a notice, and rejecting one need no question. */
export async function runKitLessonDecide(
  input: LessonDecisionInput,
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const host = resolveHostName(ctx);
  if (input.action !== 'encode') return decideLesson(input, { actor: { kind: 'agent', host }, by: host }, projectRoot);
  const evidence = [
    ...(input.encodedRef ? ['--ref', input.encodedRef] : []),
    ...(input.reason ? ['--reason', input.reason] : []),
  ];
  const decision = await requestDecision(
    ctx,
    {
      operation: `lesson:${input.action}`,
      argv: ['lesson', input.action, input.lessonId, '--by', '<your name>', ...evidence],
      summary: `Run lesson ${input.action} on ${input.lessonId}?`,
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
  return decideLesson(input, { actor: { kind: 'human' }, by: host }, projectRoot);
}

async function decideLesson(input: LessonDecisionInput, decider: Decider, projectRoot: string): Promise<ApprovalToolResult> {
  const res = await transitionLesson(projectRoot, {
    id: input.lessonId,
    to: LESSON_TARGET[input.action],
    ...decider,
    ...(input.encodedRef ? { encodedRef: input.encodedRef } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  });
  if (!res.ok) return { ok: false, error: res.error.message };
  if (input.action !== 'activate') return { ok: true, value: res.value };
  return { ok: true, value: { ...res.value, notice: await activationNotice(projectRoot, res.value) } };
}

const TUNE_TARGET: Record<'apply' | 'reject' | 'keep' | 'revert', 'applied' | 'rejected' | 'kept' | 'reverted'> = {
  apply: 'applied',
  reject: 'rejected',
  keep: 'kept',
  revert: 'reverted',
};

type TuneDecisionInput = {
  readonly proposalId: string;
  readonly action: 'apply' | 'reject' | 'keep' | 'revert';
  readonly ref?: string;
  readonly reason?: string;
};

/** Asks the user before a tuning change is applied or kept. Rejecting or reverting one needs no question. */
export async function runKitTuneDecide(
  input: TuneDecisionInput,
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const host = resolveHostName(ctx);
  if (input.action === 'reject' || input.action === 'revert') {
    return decideTuning(input, { actor: { kind: 'agent', host }, by: host }, projectRoot);
  }
  const evidence = [
    ...(input.ref ? ['--ref', input.ref] : []),
    ...(input.reason ? ['--reason', input.reason] : []),
  ];
  const decision = await requestDecision(
    ctx,
    {
      operation: `tune:${input.action}`,
      argv: ['tune', input.action, input.proposalId, '--by', '<your name>', ...evidence],
      summary: `Run tune ${input.action} on ${input.proposalId}?`,
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
  return decideTuning(input, { actor: { kind: 'human' }, by: host }, projectRoot);
}

async function decideTuning(input: TuneDecisionInput, decider: Decider, projectRoot: string): Promise<ApprovalToolResult> {
  const res = await decideTuningProposal({
    projectRoot,
    id: input.proposalId,
    to: TUNE_TARGET[input.action],
    ...decider,
    ...(input.ref ? { ref: input.ref } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  });
  return res.ok ? { ok: true, value: res.value } : { ok: false, error: res.error.message };
}

const ADMIN_ARGV = {
  'verdict-key-rotate': ['verdict-key', 'rotate'],
  bootstrap: ['bootstrap'],
  'config-init': ['config', 'init'],
  'mod-profile': ['mod-profile'],
} as const;

const ADMIN_COMMAND = {
  bootstrap: bootstrapCommand,
  'config-init': configCommand,
  'mod-profile': modProfileCommand,
} as const;

export async function runKitAdminAction(
  input: { action: 'verdict-key-rotate' | 'bootstrap' | 'config-init' | 'mod-profile'; args?: string[] },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const argv = [...ADMIN_ARGV[input.action], ...(input.args ?? [])];
  const decision = await requestDecision(
    ctx,
    {
      operation: input.action,
      argv,
      summary: `Run kit ${argv.join(' ')}`,
      phrase: REQUIRED_CONFIRM_PHRASES[input.action],
    },
    projectRoot,
  );
  if (decision.kind === 'return') return decision.result;
  if (input.action === 'verdict-key-rotate') {
    const configDir = accountConfigDir();
    if (configDir === null) return { ok: false, error: NO_KEY_HOME };
    const keyId = rotateVerdictKey(configDir);
    return { ok: true, value: { keyId, path: verdictKeyPath(configDir), trusted: true } };
  }
  return runCliCapture(ADMIN_COMMAND[input.action], argv.slice(1), projectRoot);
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
