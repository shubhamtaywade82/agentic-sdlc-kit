// packages/cli/src/commands/taskview/bridge.ts
//
// `kit taskview link|drain|reconcile|status`: Phase 3 operator commands over
// the Kit-owned durable bridge. Link records the link and queues projection;
// drain runs due projection jobs; reconcile processes the inbox, detects
// drift, invalidates vanished links, and drains projections; status reports
// state and dead letters without webhook payloads or credentials.

import { escapeControls } from '@agentic-sdlc-kit/core';
import { linkTaskToOutcome } from '../../application/taskview/links.js';
import {
  reconcileBridge,
  type ReconcileReport,
} from '../../application/taskview/reconcile.js';
import { taskViewCredentials } from '../../application/taskview/results.js';
import { bridgeStatus, type BridgeStatusReport } from '../../application/taskview/status.js';
import type { DrainSummary } from '../../application/taskview/worker.js';
import { drainOutbox } from '../../application/taskview/worker.js';
import type { CommandContext, CommandResult } from '../types.js';
import { parseFlags, positiveInt, refuse, writeJson } from './shared.js';

export const BRIDGE_USAGE = [
  'Usage: kit taskview link <goalId> <taskId> <requestId> [--json]',
  '       kit taskview drain [--json]',
  '       kit taskview reconcile [--json]',
  '       kit taskview status [--json]',
  '',
  'link records a durable link from a TaskView task to a recorded Kit WorkOutcome',
  'and queues its projection. drain runs due TaskView projection jobs. reconcile',
  'processes the durable webhook inbox, repairs drift from Kit state, invalidates',
  'deleted or mismatched tasks, and drains projections. status summarises links,',
  'inbox, outbox, and dead letters.',
].join('\n');

const MISSING_CREDS = 'TASKVIEW_URL and TASKVIEW_TOKEN must be set';

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return escapeControls(message);
}

function summaryLine(summary: DrainSummary): string {
  return [
    `Projection drain: processed ${summary.processed}, succeeded ${summary.succeeded},`,
    `skipped ${summary.skipped}, retried ${summary.retried},`,
    `dead-lettered ${summary.deadLettered}, cancelled ${summary.cancelled},`,
    `superseded ${summary.superseded}.`,
  ].join(' ');
}

async function runLink(ctx: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  const parsed = parseFlags(argv, ['--json']);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  if (parsed.words.length !== 4) return refuse(ctx, BRIDGE_USAGE, 2);
  const goalId = positiveInt(parsed.words[1] ?? '');
  const taskId = positiveInt(parsed.words[2] ?? '');
  const requestId = parsed.words[3] ?? '';
  if (goalId === null || taskId === null) {
    return refuse(ctx, 'goalId and taskId must be positive integers', 2);
  }
  try {
    const result = await linkTaskToOutcome(
      ctx.cwd,
      { goalId, taskId, requestId },
      { env: process.env, now: new Date() },
    );
    if (!result.ok) return refuse(ctx, result.message, 1);
    if (parsed.json) {
      ctx.stdout(writeJson(result));
      return { exitCode: 0 };
    }
    const link = result.link;
    const job = result.job;
    ctx.stdout(
      [
        `Linked TaskView task #${link.taskId} in project ${link.goalId} to ${escapeControls(link.result.requestId)} (${result.status}, revision ${link.revision}).`,
        `Projection job: ${job === undefined ? 'none' : `${job.id} (${job.status})`}.`,
      ].join('\n') + '\n',
    );
    return { exitCode: 0 };
  } catch (error) {
    return refuse(ctx, messageOf(error), 1);
  }
}

async function runDrain(ctx: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  const parsed = parseFlags(argv, ['--json']);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  if (parsed.words.length !== 1) return refuse(ctx, BRIDGE_USAGE, 2);
  if (taskViewCredentials(process.env) === null) return refuse(ctx, MISSING_CREDS, 2);
  try {
    const summary = await drainOutbox(ctx.cwd, { env: process.env, now: new Date() });
    const ok = summary.retried === 0 && summary.deadLettered === 0;
    ctx.stdout(parsed.json ? writeJson({ ok, ...summary }) : `${summaryLine(summary)}\n`);
    return { exitCode: ok ? 0 : 1 };
  } catch (error) {
    return refuse(ctx, messageOf(error), 1);
  }
}

function formatReconcile(report: ReconcileReport): string {
  const lines = [
    `Reconcile: ${report.ok ? 'ok' : 'drift or failures'}`,
    `Inbox processed: ${report.inbox.processed} (invalidated ${report.inbox.invalidated}, projection jobs ${report.inbox.jobsEnqueued})`,
    `Links checked: ${report.linksChecked}; drift found: ${report.driftFound}; invalidated: ${report.invalidated.length}; jobs enqueued: ${report.jobsEnqueued}`,
    summaryLine(report.drain),
  ];
  if (report.failures.length > 0) {
    lines.push('Failures:');
    lines.push(
      ...report.failures.map(
        (failure) => `  - ${escapeControls(failure.workItemId)}: ${escapeControls(failure.error)}`,
      ),
    );
  }
  if (report.invalidated.length > 0) {
    lines.push(`Invalidated links: ${report.invalidated.map(escapeControls).join(', ')}`);
  }
  return `${lines.join('\n')}\n`;
}

async function runReconcile(ctx: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  const parsed = parseFlags(argv, ['--json']);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  if (parsed.words.length !== 1) return refuse(ctx, BRIDGE_USAGE, 2);
  try {
    const report = await reconcileBridge(ctx.cwd, { env: process.env, now: new Date() });
    ctx.stdout(parsed.json ? writeJson(report) : formatReconcile(report));
    return { exitCode: report.ok ? 0 : 1 };
  } catch (error) {
    return refuse(ctx, messageOf(error), 1);
  }
}

function formatStatus(report: BridgeStatusReport): string {
  const lines = [
    `Links: ${report.links.total} total, ${report.links.active} active, ${report.links.invalidated} invalidated, ${report.links.staleProjection} stale projection`,
    `Inbox: ${report.inbox.total} total, ${report.inbox.pending} pending, ${report.inbox.processed} processed`,
    `Outbox: ${report.outbox.total} total, ${report.outbox.pending} pending, ${report.outbox['in-flight']} in-flight, ${report.outbox.succeeded} succeeded, ${report.outbox['dead-letter']} dead-letter, ${report.outbox.cancelled} cancelled, ${report.outbox.superseded} superseded`,
  ];
  if (report.deadLetters.length === 0) {
    lines.push('Dead letters: none');
  } else {
    lines.push('Dead letters:');
    lines.push(
      ...report.deadLetters.map(
        (job) =>
          `  - ${job.jobId} ${job.workItemId} (attempts ${job.attempts}/${job.maxAttempts}): ${escapeControls(job.lastError)}`,
      ),
    );
  }
  return `${lines.join('\n')}\n`;
}

async function runStatus(ctx: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  const parsed = parseFlags(argv, ['--json']);
  if (typeof parsed === 'string') return refuse(ctx, parsed, 2);
  if (parsed.words.length !== 1) return refuse(ctx, BRIDGE_USAGE, 2);
  try {
    const report = await bridgeStatus(ctx.cwd, process.env);
    ctx.stdout(parsed.json ? writeJson(report) : formatStatus(report));
    return { exitCode: 0 };
  } catch (error) {
    return refuse(ctx, messageOf(error), 1);
  }
}

export async function runBridgeCommand(
  ctx: CommandContext,
  argv: readonly string[],
): Promise<CommandResult> {
  const subcommand = argv.find((arg) => !arg.startsWith('-'));
  switch (subcommand) {
    case 'link':
      return runLink(ctx, argv);
    case 'drain':
      return runDrain(ctx, argv);
    case 'reconcile':
      return runReconcile(ctx, argv);
    case 'status':
      return runStatus(ctx, argv);
    default:
      return refuse(ctx, `unknown taskview subcommand '${subcommand ?? ''}'`, 2);
  }
}
