// packages/cli/src/commands/improve-kit.ts
//
// The "kit" target of `kit improve` (ADR-0028): feedback about the kit itself, never about the
// user's project. `scan` lists the local sanitized records. `issues` previews them as generic
// issues and, only with --key <key> --submit --yes, files one upstream under the user's own GitHub
// login, after the egress check and a duplicate search.
import { improvement } from '@agentic-sdlc-kit/core';
import type { KitFeedback } from '@agentic-sdlc-kit/contracts';
import {
  createIssue,
  findExistingIssue,
  KIT_UPSTREAM_REPO,
  newIssueUrl,
  type GhRunner,
} from '../application/improvement/upstream.js';
import type { CommandContext, CommandResult } from './types.js';

export interface KitIssueOptions {
  readonly key?: string;
  readonly submit: boolean;
  readonly yes: boolean;
}

type Draft = ReturnType<typeof improvement.renderKitIssue>;

function fail(ctx: CommandContext, message: string, exitCode: number): CommandResult {
  ctx.stderr(`kit improve: ${message}\n`);
  return { exitCode, message };
}

const NOTHING = 'Nothing recorded. Capture is opt-in: set kitFeedback.capture: true in .ai-kit/improvement.yml.\n';

function renderList(records: ReadonlyArray<KitFeedback>): string {
  if (records.length === 0) return `## Kit feedback (local, not sent)\n\n${NOTHING}`;
  const rows = records.map((r) => `| \`${r.key}\` | ${r.command} | ${r.errorCode ?? r.failure} | ${r.occurrences} |`);
  return ['## Kit feedback (local, not sent)', '', '| Key | Command | Error | Seen |', '| --- | --- | --- | --- |', ...rows, ''].join('\n');
}

export async function kitScan(ctx: CommandContext, root: string, format: 'json' | 'md'): Promise<CommandResult> {
  const records = await improvement.listKitFeedback(root);
  ctx.stdout(format === 'md' ? renderList(records) : `${JSON.stringify(records, null, 2)}\n`);
  return { exitCode: 0 };
}

function preview(record: KitFeedback, draft: Draft): string {
  return `--- ${record.key} (preview; nothing has been sent) ---\nTitle: ${draft.title}\n\n${draft.body}\n`;
}

function offerLink(ctx: CommandContext, draft: Draft, reason: string, exitCode: number): CommandResult {
  ctx.stdout(`${reason}. Nothing was sent. To submit it in your browser instead, open:\n${newIssueUrl(draft.title, draft.body)}\n`);
  return { exitCode };
}

async function send(ctx: CommandContext, gh: GhRunner, record: KitFeedback, draft: Draft): Promise<CommandResult> {
  const existing = await findExistingIssue(gh, improvement.reportKeyToken(record.key));
  if (existing.code === 127) return offerLink(ctx, draft, 'gh is not installed', 0);
  if (existing.code !== 0) return offerLink(ctx, draft, 'gh could not search upstream (run gh auth login)', 1);
  if (existing.url) {
    ctx.stdout(`Already reported: ${existing.url}\nNothing new was filed. Add a thumbs-up there if it affects you.\n`);
    return { exitCode: 0 };
  }
  const created = await createIssue(gh, draft.title, draft.body);
  if (created.code !== 0) return offerLink(ctx, draft, 'gh could not create the issue', 1);
  ctx.stdout(`Filed: ${created.stdout.trim()}\n`);
  return { exitCode: 0 };
}

async function selectRecords(root: string, key: string | undefined): Promise<KitFeedback[]> {
  if (key === undefined) return improvement.listKitFeedback(root);
  const one = await improvement.readKitFeedback(root, key);
  return one ? [one] : [];
}

export async function kitIssues(ctx: CommandContext, root: string, opts: KitIssueOptions, gh: GhRunner): Promise<CommandResult> {
  const records = await selectRecords(root, opts.key);
  if (opts.key !== undefined && records.length === 0) return fail(ctx, `no valid local record for key ${opts.key}`, 2);
  if (!opts.submit) {
    if (records.length === 0) ctx.stdout(NOTHING);
    for (const r of records) ctx.stdout(preview(r, improvement.renderKitIssue(r)));
    return { exitCode: 0 };
  }
  const record = records[0];
  if (opts.key === undefined || record === undefined) return fail(ctx, '--submit needs --key <key>: reports are sent one at a time', 2);
  const draft = improvement.renderKitIssue(record);
  ctx.stdout(preview(record, draft));
  const blocked = improvement.egressFindings(`${draft.title}\n${draft.body}`);
  if (blocked.length > 0) return fail(ctx, `blocked: outbound text matched ${blocked.join(', ')}; nothing was sent`, 2);
  if (!opts.yes) {
    ctx.stdout(`This will be filed on github.com/${KIT_UPSTREAM_REPO} under your GitHub account.\nRun again with --yes to send it.\n`);
    return { exitCode: 0 };
  }
  return send(ctx, gh, record, draft);
}
