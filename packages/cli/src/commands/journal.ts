// packages/cli/src/commands/journal.ts
//
// `kit journal <feature-id> [--verify] [--json] [--limit N]`
//
// Read and verify the hash-chained execution journal (ADR-0021 §3),
// persisted at .ai-kit/journal/feature-runs/<featureId>.jsonl.
//
// The journal is the EXECUTED record — what happened, in order, with a
// tamper-evident hash chain. The run state remains the authority for
// phase advancement; this command observes, it never decides.
//
// Honest limits: --verify detects modification, insertion, and
// reordering. Tail truncation is NOT detectable from the journal alone
// (ADR-0021 §3.4); the verification output includes the last verified
// hash so it can be anchored externally.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  codeStateFingerprint,
  completionVerdictPath,
  computeKitCompletionVerdict,
  ignoredVerdictKeysNote,
  readCriteriaLock,
  readJournal,
  trustedVerdictKeys,
  verifyJournal,
  type JournalVerification,
} from '@agentic-sdlc-kit/core';
import {
  verifyCompletionVerdict,
  type CompletionVerdictCheck,
  type CompletionVerdictExpectation,
  type JournalEvent,
  type KitJournalRead,
} from '@agentic-sdlc-kit/contracts';
import { escapeControls } from '../output/index.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const DEFAULT_HUMAN_LIMIT = 50;

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit journal: ${message}\n`);
  return { exitCode: 1, message };
}

export const journalCommand: Command = {
  name: 'journal',
  summary: 'Read or verify the hash-chained execution journal for a feature run (ADR-0021).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const isJson = ctx.argv.includes('--json');
    const verify = ctx.argv.includes('--verify');
    const positional = ctx.argv.filter((a) => !a.startsWith('-'));
    const featureId = positional[0];
    if (!featureId) {
      return fail(ctx, 'missing required feature identifier (e.g. FEATURE-001)');
    }
    const root = path.resolve(ctx.cwd, '.');

    if (verify) return verifyRun(ctx, root, featureId);

    const res = await readJournal(root, featureId);
    if (!res.ok) return fail(ctx, res.error.message);
    const events = res.value;

    if (isJson) {
      ctx.stdout(JSON.stringify(events, null, 2) + '\n');
      return { exitCode: 0 };
    }

    const limitIdx = ctx.argv.indexOf('--limit');
    const limitArg = limitIdx >= 0 ? ctx.argv[limitIdx + 1] : undefined;
    const limit =
      limitArg && Number.isInteger(Number(limitArg)) && Number(limitArg) > 0
        ? Number(limitArg)
        : DEFAULT_HUMAN_LIMIT;
    const shown = events.slice(-limit);
    if (shown.length < events.length) {
      ctx.stdout(`… ${events.length - shown.length} earlier event(s) hidden (use --limit) …\n`);
    }
    for (const event of shown) {
      ctx.stdout(formatEvent(event));
    }
    if (events.length === 0) {
      ctx.stdout(`Journal for ${featureId} is empty.\n`);
    }
    return { exitCode: 0 };
  },
};

/** `--verify`: checks the chain and reports both completion verdicts. Read-only: it never signs or appends. */
async function verifyRun(
  ctx: CommandContext,
  root: string,
  featureId: string,
): Promise<CommandResult> {
  const res = await verifyJournal(root, featureId);
  if (!res.ok) return fail(ctx, res.error.message);
  const signedCompletion = await readSignedCompletion(root, featureId, res.value.anchorHash);
  if (ctx.argv.includes('--json')) {
    const completionVerdict = await computeKitCompletionVerdict({ projectRoot: root, featureId });
    const report = { featureId, valid: true, ...res.value, completionVerdict, signedCompletion };
    ctx.stdout(JSON.stringify(report, null, 2) + '\n');
    return { exitCode: 0 };
  }
  ctx.stdout(formatVerification(featureId, res.value) + formatSignedVerdict(signedCompletion));
  const note = signedCompletion.check.ok ? null : ignoredVerdictKeysNote();
  if (note !== null) ctx.stderr(`${note}\n`);
  return { exitCode: 0 };
}

/** The run's signed verdict and what a gate needs to judge it. `check` is for the operator: a gate must run its own. */
interface SignedCompletion {
  readonly verdict: unknown;
  readonly journal: KitJournalRead;
  readonly check: CompletionVerdictCheck;
}

async function readSignedCompletion(
  root: string,
  featureId: string,
  anchorHash = '',
): Promise<SignedCompletion> {
  const read = await readJournal(root, featureId);
  if (!read.ok) {
    const { message: reason } = read.error;
    const check = { ok: false, reason: 'kit_unreachable', detail: reason } as const;
    return { verdict: null, journal: { status: 'unreachable', reason }, check };
  }
  const journal = { status: 'available', events: read.value, anchorHash } as const;
  const verdictFile = completionVerdictPath(root, featureId);
  const verdict = await readVerdictFile(verdictFile);
  if (verdict === null) {
    // Without a verdict there is nothing to compare, and fingerprinting reads every work file.
    const detail = `no readable verdict at ${verdictFile}`;
    return { verdict, journal, check: { ok: false, reason: 'malformed_verdict', detail } };
  }
  const expected = await observeRun(root, featureId, read.value);
  const trustedKeys = trustedVerdictKeys();
  const check = verifyCompletionVerdict({ verdict, expected, journal, trustedKeys });
  return { verdict, journal, check };
}

async function readVerdictFile(file: string): Promise<unknown> {
  try {
    // Reading a FIFO would never return.
    if (!(await fs.lstat(file)).isFile()) return null;
    return JSON.parse(await fs.readFile(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** The run as it is now. A value that cannot be observed stays blank, which the verifier refuses. */
async function observeRun(
  root: string,
  featureId: string,
  events: readonly JournalEvent[],
): Promise<CompletionVerdictExpectation> {
  const lock = await readCriteriaLock(root, featureId);
  const codeState = await codeStateFingerprint(root);
  const finalized = events.filter(
    (event) => event.kind === 'workflow.finalized' && event.payload['dryRun'] !== true,
  );
  return {
    runId: featureId,
    taskId: featureId,
    workflow: 'feature',
    acceptanceCriteriaHash: (lock.ok && lock.value?.lockHash) || '',
    evidenceLedgerHash: finalized.at(-1)?.hash ?? '',
    codeStateHash: codeState.ok ? codeState.value : '',
  };
}

function formatSignedVerdict({ verdict, check }: SignedCompletion): string {
  if (check.ok) return 'Signed verdict: VALID\n';
  // The detail can quote the verdict file, which an agent can write.
  const detail = escapeControls(check.detail);
  return `Signed verdict: ${verdict === null ? 'none' : check.reason} (${detail})\n`;
}

function formatVerification(featureId: string, result: JournalVerification): string {
  const hash = result.lastHash ? ` (last hash ${result.lastHash.slice(0, 12)}…)` : '';
  return `Journal verified for ${featureId}: ${result.eventCount} event(s)${hash}${anchorNote(result)}\n`;
}

function anchorNote({ anchor, anchorHash }: JournalVerification): string {
  if (anchor === 'truncated') {
    return (
      `\nWARNING: tail truncation detected — the persisted anchor records seq ` +
      `hash ${escapeControls(anchorHash?.slice(0, 12) ?? '')}… but the journal tail is different. ` +
      `Events were removed after the last append and the chain re-chained; treat the run's ` +
      `history as incomplete (kit journal --verify, WF-05).`
    );
  }
  if (anchor === 'match') return '';
  return (
    '\nNote: no tail anchor is persisted for this run (pre-1.22 journal or anchor write ' +
    'failed); tail truncation cannot be ruled out.'
  );
}

function formatEvent(event: JournalEvent): string {
  const actor =
    event.actor.host !== undefined ? `${event.actor.kind}:${event.actor.host}` : event.actor.kind;
  const task = event.taskId !== undefined ? ` ${event.taskId}` : '';
  const detail = Object.entries(event.payload)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' ');
  const line = `[${event.seq}] ${event.ts} ${event.kind}${task} (${actor})${detail ? ` ${detail}` : ''}`;
  // Payload strings come from the journal file, so a newline in one must not print a line of its own.
  return `${escapeControls(line)}\n`;
}

function formatHelp(): string {
  return [
    'Usage: kit journal <feature-id> [--verify] [--json] [--limit N]',
    '',
    'Read or verify the hash-chained execution journal for a feature run:',
    'every workflow event, in order, with a tamper-evident hash chain',
    '(ADR-0021). The journal observes; it never decides.',
    '',
    'Options:',
    '  --verify  verify the chain (seq continuity + hash linkage + digests) and',
    '            report whether the signed completion verdict is valid (ADR-0059)',
    '  --json    machine-readable events (or verification result)',
    '  --limit N list only the last N events (default 50, human output only)',
    '  --help    Show this message',
    '',
    'Exit codes:',
    '  0  listed or verified',
    '  1  error: journal missing, unreadable, or (with --verify) chain violated',
    '',
  ].join('\n');
}
