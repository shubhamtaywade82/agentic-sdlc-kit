// `kit approvals add` as an in-session form (ADR-0060 Amendment 5). A standing approval switches later
// questions off, so this form is never answered by a standing or session grant, offers no "approve once"
// pick, and takes a typed phrase that names the pattern.

import {
  computeActionDigest,
  escapeControls,
  HIGH_IMPACT_OPS,
  ignoredApprovalsNote,
  saveGrant,
  shellLine,
  typedRoute,
} from '@agentic-sdlc-kit/core';
import {
  requestApproval,
  resolveHostName,
  type ApprovalToolResult,
  type PromptSpec,
  type ToolContextLike,
} from './elicitation-bridge.js';

const HERE = 'This repository only';
const EVERY = 'Every repository';

const phraseFor = (pattern: string): string => `ALLOW ${pattern}`;

/** What Kit stops asking about once the grant exists. Mirrors `patternMatchesOp`. */
function coverage(pattern: string): string {
  if (pattern === '*') {
    return `It covers every operation a standing approval can answer. It does not cover ${[...HIGH_IMPACT_OPS].join(', ')}.`;
  }
  if (HIGH_IMPACT_OPS.has(pattern)) {
    return `\`${pattern}\` is high-impact. Kit stops asking before it, including for any phrase it asks you to type.`;
  }
  if (pattern.endsWith(':*'))
    return `It covers every operation that starts with \`${pattern.slice(0, -1)}\`.`;
  return `It covers the operation \`${pattern}\`.`;
}

async function formSpec(pattern: string, projectRoot: string): Promise<PromptSpec> {
  const phrase = phraseFor(pattern);
  const lines = [
    `Add a standing approval for \`${pattern}\`? Kit will not ask you again until you revoke it.`,
    coverage(pattern),
    `This repository: ${escapeControls(projectRoot)}`,
    `To approve, type: ${phrase}. To remove it later: ${shellLine(['kit', 'approvals', 'revoke', pattern])}`,
  ];
  const note = await ignoredApprovalsNote();
  const message = [...lines, ...(note === null ? [] : [note])].join('\n');
  const digest = computeActionDigest(['approvals', 'add', pattern, message], projectRoot);
  return {
    key: `approvals-add:${digest.slice(0, 16)}`,
    operation: 'approvals-add',
    summary: message,
    route: typedRoute(['approvals', 'add', pattern]),
    form: {
      message,
      requestedSchema: {
        type: 'object',
        properties: {
          confirmPhrase: { type: 'string', title: `Type ${phrase} to approve` },
          where: {
            type: 'string',
            title: 'Where it applies (this repository if blank)',
            enum: [HERE, EVERY],
          },
        },
        required: ['confirmPhrase'],
      },
    },
    questions: [
      {
        id: 'confirmPhrase',
        prompt: message,
        why: 'Adds a standing approval',
        options: [],
        required: true,
      },
    ],
    requiredConfirmPhrase: phrase,
    actionDigest: digest,
  };
}

/** The repository the user picked, or null for an answer the form never offered. Blank is the narrow one. */
function pickedRepo(where: unknown, projectRoot: string): string | null {
  if (where === undefined || where === '' || where === HERE) return projectRoot;
  return where === EVERY ? '*' : null;
}

export async function runKitApprovalsAdd(
  { pattern }: { pattern: string },
  ctx: ToolContextLike,
  projectRoot: string,
): Promise<ApprovalToolResult> {
  const spec = await formSpec(pattern, projectRoot);
  const asked = await requestApproval(ctx, spec, projectRoot);
  if (asked.kind === 'return') return asked.result;
  const phrase = phraseFor(pattern);
  if (String(asked.content['confirmPhrase'] ?? '').trim() !== phrase) {
    return { ok: false, error: `confirmation phrase must be '${phrase}' (nothing added)` };
  }
  const repo = pickedRepo(asked.content['where'], projectRoot);
  if (repo === null) return { ok: false, error: 'unknown repository choice (nothing added)' };
  const saved = await saveGrant({
    pattern,
    scope: 'always',
    repo,
    grantedVia: 'host-attested',
    host: resolveHostName(ctx),
  });
  return saved.ok ? { ok: true, value: { grant: saved.grant } } : { ok: false, error: saved.error };
}
