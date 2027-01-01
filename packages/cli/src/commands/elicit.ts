// packages/cli/src/commands/elicit.ts
//
// `kit elicit <FEATURE-ID> [--stack <a,b>] [--answer <id>=<value>]... [--answers <file.json>] [--check] [--json]`
//
// Requirements elicitation. Interactive on a TTY: asks each unanswered question
// and saves after every answer. Non-interactive (--answer, --answers, or no TTY) never
// guesses: an unanswered blocking question fails the run. --check reports the
// gate without asking anything.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import {
  applicableQuestions,
  emptyRecordV2,
  exemptionPath,
  gateStatus,
  loadElicitationRecord,
  QUESTION_BANK,
  QUESTION_STACKS,
  readQuestionStacks,
  recordAnswer,
  typedRoute,
  unanswered,
  validateProposal,
  type AnswerSource,
  type ElicitationRecord,
  type Question,
  type QuestionStack,
} from '@agentic-sdlc-kit/core';
import type { ClarificationQuestion } from '@agentic-sdlc-kit/contracts';
import { refuseAgent, resolveDeclaredActor } from '../application/human-only.js';
import { draftNotice } from '../application/notices.js';
import { loadCockpit } from './cockpit.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const FEATURE_ID = /^[A-Za-z][A-Za-z0-9-]{1,63}$/;

const VALUE_FLAGS: ReadonlySet<string> = new Set(['--stack', '--answer', '--answers', '--reason', '--questions']);
const MIN_EXEMPTION_REASON = 5;

/** First argument that is neither a flag nor the value of a value-taking flag. */
function firstPositional(argv: ReadonlyArray<string>): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (VALUE_FLAGS.has(a)) {
      i += 1;
      continue;
    }
    if (!a.startsWith('-')) return a;
  }
  return undefined;
}

function flagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const i = argv.indexOf(flag);
  return i === -1 ? undefined : argv[i + 1];
}

/**
 * Stacks from --stack (validated), else the profile's `stack` list. The profile
 * read is the same one the clarification gate uses, so the two cannot disagree.
 */
async function resolveStacks(
  ctx: CommandContext,
): Promise<{ stacks: QuestionStack[]; unknown: string[]; error?: string }> {
  const flag = flagValue(ctx.argv, '--stack');
  if (flag === undefined) {
    const res = await readQuestionStacks(ctx.cwd);
    return res.ok
      ? { stacks: res.value, unknown: [] }
      : { stacks: [], unknown: [], error: res.error.message };
  }
  const names = flag.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = names.filter((n) => !QUESTION_STACKS.has(n));
  return { stacks: names.filter((n) => QUESTION_STACKS.has(n)) as QuestionStack[], unknown };
}

/** ADR-0021: a declared agent host may record assumptions where the bank allows them, never a user's answer. */
function refuseAgentAnswers(ctx: CommandContext, host: string | undefined): CommandResult {
  ctx.stderr(
    `kit elicit: clarification.requires-human: answers are human decisions; declared agent host ` +
      `'${host ?? '(unnamed)'}' may record only assumptions, for users, done, rollback and the optional questions (nothing saved). ` +
      'Call the Kit tool `kit_elicit`, which asks the user in this session.\n',
  );
  return { exitCode: 3, message: 'clarification requires a human' };
}


async function saveRecord(file: string, record: ElicitationRecord): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(record, null, 2) + '\n', 'utf8');
}

/** Answers file: { "<questionId>": "value" } or { "<questionId>": { value, source } }. */
function parseAnswersFile(raw: string): AnswerEntry[] {
  const obj = JSON.parse(raw) as Record<string, unknown>;
  return Object.entries(obj).map(([id, v]) => {
    if (typeof v === 'string') return { id, value: v, source: 'user' as const };
    const entry = v as { value?: unknown; source?: unknown };
    return {
      id,
      value: String(entry.value ?? ''),
      source: entry.source === 'assumption' ? ('assumption' as const) : ('user' as const),
    };
  });
}

type AnswerEntry = { id: string; value: string; source: AnswerSource };

/** Every `--answer <id>=<value>`, so a person can answer on one line where no prompt can open. */
function inlineAnswers(argv: ReadonlyArray<string>): AnswerEntry[] | null {
  const entries: AnswerEntry[] = [];
  for (const [i, arg] of argv.entries()) {
    if (arg !== '--answer') continue;
    const [, id, value] = /^([a-z][a-z0-9-]*)=(.*)$/s.exec(argv[i + 1] ?? '') ?? [];
    if (id === undefined || value === undefined) return null;
    entries.push({ id, value, source: 'user' });
  }
  return entries;
}

/** What is still open, and how to answer it without a TTY. */
function pendingHelp(featureId: string, pending: readonly { id: string; prompt?: string; blocking: boolean; options?: readonly string[] }[]): string {
  const next = pending.find((q) => q.blocking) ?? pending[0];
  if (next === undefined) return '';
  const example = typedRoute(['elicit', featureId, '--answer', `${next.id}=${next.options?.[0] ?? '<your answer>'}`]);
  const list = pending.map((q) => formatQuestion(q as { id: string; prompt: string; blocking?: boolean; options?: readonly string[]; why?: string }, true)).join('\n');
  return `${pending.length} question(s) pending; no TTY, so nothing was asked.\n${list}\n\nAgents: call the Kit tool \`kit_elicit\`, which asks the user in this session. ${example}. Repeat --answer for more questions.\n`;
}

function formatQuestion(q: { id: string; prompt: string; blocking?: boolean; options?: readonly string[]; multiSelect?: boolean; why?: string }, listOptions: boolean): string {
  const many = q.multiSelect === true ? ' (one or more, comma-separated)' : '';
  const opts = listOptions && (q.options?.length ?? 0) > 0 ? `  [${q.options!.join(' | ')}]${many}` : '';
  const tag = q.blocking ? 'BLOCKING' : 'optional';
  const why = q.why ? `\n  why: ${q.why}` : '';
  return `\n${q.id} (${tag}): ${q.prompt}${opts}${why}`;
}

async function interactive(
  questions: (Question | { id: string; prompt: string; blocking: boolean; options?: readonly string[] })[],
  file: string,
  record: ElicitationRecord,
  ctx: CommandContext,
): Promise<ElicitationRecord> {
  const cockpit = await loadCockpit();
  const rl = cockpit === null ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
  // The select takes one option, so a multiple choice is typed, comma-separated.
  const ask = async (q: { options?: readonly string[]; multiSelect?: boolean }): Promise<string> =>
    cockpit !== null
      ? cockpit.askAnswer(q.multiSelect === true ? [] : (q.options ?? []))
      : ((await rl?.question('> ')) ?? '').trim();
  let current = record;
  try {
    for (const q of questions) {
      // The termina select already shows the options; only the readline fallback needs them inline.
      ctx.stdout(formatQuestion(q, cockpit === null || ('multiSelect' in q && q.multiSelect === true)) + '\n');
      const answer = await ask(q);
      if (answer === '' || answer.toLowerCase() === 'skip') {
        if (q.blocking) ctx.stdout('  blocking question; it stays open until answered\n');
        continue;
      }
      const questionBank = record.schemaVersion === 2 && record.proposal ? record.proposal.questions : QUESTION_BANK;
      const res = recordAnswer(current, questionBank as never, q.id, answer, 'user', new Date());
      if (!res.ok) {
        ctx.stdout(`  not accepted: ${JSON.stringify(res.error)}\n`);
        continue;
      }
      current = res.record;
      await saveRecord(file, current);
    }
  } finally {
    rl?.close();
  }
  return current;
}

type ApplicableQuestion = Question | ClarificationQuestion;

function report(ctx: CommandContext, featureId: string, file: string, applicable: readonly ApplicableQuestion[], record: ElicitationRecord, json: boolean): number {
  const gate = gateStatus(applicable, record);
  if (json) {
    ctx.stdout(JSON.stringify({ featureId, record: file, gate, answered: record.answers.length }, null, 2) + '\n');
  } else {
    ctx.stdout(`elicitation ${featureId}: ${record.answers.length} answered; gate ${gate.open ? 'OPEN' : 'CLOSED'}\n`);
    for (const id of gate.missingBlocking) ctx.stdout(`  missing blocking answer: ${id}\n`);
    ctx.stdout(`record: ${file}\n`);
  }
  return gate.open ? 0 : 1;
}

/**
 * A human decision: a feature that predates the clarification gate is exempt
 * from it. A declared agent host is refused (ADR-0021). Without this exemption
 * a feature with no record cannot start.
 */
async function exempt(ctx: CommandContext, featureId: string): Promise<CommandResult> {
  const refusal = refuseAgent('elicit', ctx);
  if (refusal !== null) {
    ctx.stderr(`kit elicit: ${refusal}\n`);
    return { exitCode: 3, message: 'exemption requires a human' };
  }
  const reason = (flagValue(ctx.argv, '--reason') ?? '').trim();
  if (reason.length < MIN_EXEMPTION_REASON) {
    ctx.stderr(`kit elicit: --exempt needs --reason with at least ${MIN_EXEMPTION_REASON} characters\n`);
    return { exitCode: 1, message: 'reason required' };
  }
  const file = exemptionPath(ctx.cwd, featureId);
  const body = { schemaVersion: 1, featureId, reason, exemptedBy: 'human', exemptedAt: new Date().toISOString() };
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    // 'wx' creates the file only if it is absent, so two concurrent exemptions cannot both succeed.
    await fs.writeFile(file, JSON.stringify(body, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    ctx.stderr(`kit elicit: ${featureId} is already exempt (${file})\n`);
    return { exitCode: 1, message: 'already exempt' };
  }
  ctx.stdout(`kit elicit: ${featureId} is exempt from clarification: ${reason}\n`);
  return { exitCode: 0 };
}

async function run(ctx: CommandContext): Promise<CommandResult> {
  if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
    ctx.stdout(
      [
        'kit elicit — Ask and record the elicitation questions for a feature.',
        '',
        'USAGE:',
        '  kit elicit <FEATURE-ID> [--stack <stack>...] [--check]',
        '  kit elicit <FEATURE-ID> --answer <question-id>=<value> [--answer ...] [--json]',
        '  kit elicit <FEATURE-ID> --answers <file> [--json]',
        '',
        'Records answers into docs/specifications/features/<ID>/ELICITATION.json.',
        '--check reports answered/pending counts without prompting; --answer records',
        'one answer and --answers imports a JSON file; --json emits the record as JSON.',
        'An agent may fill in users, done and rollback from the ticket, in an --answers file:',
        '  { "users": { "value": "Merchants", "source": "assumption" } }',
      ].join('\n'),
    );
    return { exitCode: 0 };
  }
  const positional = firstPositional(ctx.argv);
  if (positional === undefined || !FEATURE_ID.test(positional)) {
    ctx.stderr('kit elicit: a feature id such as FEATURE-001 is required\n');
    return { exitCode: 1, message: 'missing feature id' };
  }
  if (ctx.argv.includes('--exempt')) return exempt(ctx, positional);
  const { stacks, unknown, error } = await resolveStacks(ctx);
  if (error !== undefined) {
    ctx.stderr(`kit elicit: ${error}\n`);
    return { exitCode: 1, message: 'profile unreadable' };
  }
  if (unknown.length > 0) {
    ctx.stderr(`kit elicit: unknown stack(s): ${unknown.join(', ')}\n`);
    return { exitCode: 1, message: 'unknown stack' };
  }
  const file = path.join(ctx.cwd, 'docs', 'specifications', 'features', positional, 'ELICITATION.json');
  let applicable: readonly ApplicableQuestion[] = applicableQuestions(QUESTION_BANK, stacks);
  // KIT-029: a corrupt or unreadable record is refused, never read as empty and overwritten.
  const loaded = await loadElicitationRecord(ctx.cwd, positional);
  if (!loaded.ok) {
    ctx.stderr(`kit elicit: ${loaded.error.message} (${file}; nothing saved — fix or remove the file)\n`);
    return { exitCode: 1, message: 'elicitation record unreadable' };
  }
  let record = loaded.value;
  // v2 records use proposal questions, not bank-based applicable questions
  if (record.schemaVersion === 2 && record.proposal) {
    applicable = record.proposal.questions;
  }
  const json = ctx.argv.includes('--json');

  if (ctx.argv.includes('--check')) {
    return { exitCode: report(ctx, positional, file, applicable, record, json) };
  }

  const questionsIdx = ctx.argv.indexOf('--questions');
  const questionsPath = questionsIdx === -1 ? undefined : ctx.argv[questionsIdx + 1];
  if (questionsIdx !== -1 && (questionsPath === undefined || questionsPath.trim() === '' || questionsPath.startsWith('-'))) {
    ctx.stderr('kit elicit: --questions requires a file path\n');
    return { exitCode: 1, message: 'missing questions file' };
  }
  if (questionsPath !== undefined) {
    const actor = resolveDeclaredActor(ctx.argv);
    if (actor.kind === 'agent') {
      // Agents may propose questions (import a proposal), but the proposal itself is not an answer
    }
    let proposalData: { questions?: unknown[]; basis?: string[] };
    try {
      proposalData = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, questionsPath), 'utf8')) as { questions?: unknown[]; basis?: string[] };
    } catch (err) {
      ctx.stderr(`kit elicit: cannot read questions file: ${(err as Error).message}\n`);
      return { exitCode: 1, message: 'unreadable questions file' };
    }
    const questions = Array.isArray(proposalData.questions) ? proposalData.questions : [];
    const basis = Array.isArray(proposalData.basis) ? proposalData.basis : [];
    // Validate proposal
    const validation = validateProposal(questions as never);
    if (!validation.ok) {
      ctx.stderr(`kit elicit: proposal rejected: ${validation.reason}\n`);
      return { exitCode: 1, message: 'invalid proposal' };
    }
    // Attestation: questions empty requires non-empty basis
    if (questions.length === 0 && basis.length === 0) {
      ctx.stderr('kit elicit: attestation requires non-empty basis\n');
      return { exitCode: 1, message: 'attestation requires basis' };
    }
    const v2Record = emptyRecordV2(positional);
    v2Record.proposal = {
      proposedBy: { kind: actor.kind === 'agent' ? 'agent' : 'human', host: actor.host },
      proposedAt: new Date().toISOString(),
      questions: questions as never,
      basis,
    };
    await saveRecord(file, v2Record);
    ctx.stdout(`kit elicit: ${positional} proposal saved (${questions.length} question(s))\n`);
    return { exitCode: 0 };
  }

  const answersIdx = ctx.argv.indexOf('--answers');
  const answersPath = answersIdx === -1 ? undefined : ctx.argv[answersIdx + 1];
  if (answersIdx !== -1 && (answersPath === undefined || answersPath.trim() === '' || answersPath.startsWith('-'))) {
    ctx.stderr('kit elicit: --answers requires a file path\n');
    return { exitCode: 1, message: 'missing answers file' };
  }
  const inline = inlineAnswers(ctx.argv);
  if (inline === null) {
    ctx.stderr('kit elicit: --answer takes <question-id>=<value>\n');
    return { exitCode: 1, message: 'malformed answer' };
  }
  if (answersPath !== undefined || inline.length > 0) {
    const imported =
      answersPath === undefined
        ? []
        : parseAnswersFile(await fs.readFile(path.resolve(ctx.cwd, answersPath), 'utf8'));
    const entries = [...imported, ...inline];
    const actor = resolveDeclaredActor(ctx.argv);
    let next = record;
    for (const e of entries) {
      if (actor.kind === 'agent' && e.source === 'user') return refuseAgentAnswers(ctx, actor.host);
      const bank = record.schemaVersion === 2 && record.proposal ? record.proposal.questions : QUESTION_BANK;
      const res = recordAnswer(next, bank, e.id, e.value, e.source, new Date());
      if (!res.ok) {
        ctx.stderr(`kit elicit: rejected ${e.id}: ${JSON.stringify(res.error)} (nothing saved)\n`);
        return { exitCode: 1, message: 'answer rejected' };
      }
      next = res.record;
    }
    await saveRecord(file, next);
    const notice = draftNotice(next, entries.filter((e) => e.source === 'assumption').map((e) => e.id));
    if (notice !== null) (json ? ctx.stderr : ctx.stdout)(`${notice}\n`);
    return { exitCode: report(ctx, positional, file, applicable, next, json) };
  }

  const pending = unanswered(applicable, record);
  if (!process.stdin.isTTY) {
    ctx.stdout(`kit elicit: ${pendingHelp(positional, pending)}`);
    return { exitCode: report(ctx, positional, file, applicable, record, json) };
  }
  const declared = resolveDeclaredActor(ctx.argv);
  if (declared.kind === 'agent') return refuseAgentAnswers(ctx, declared.host);
  record = await interactive(pending, file, record, ctx);
  return { exitCode: report(ctx, positional, file, applicable, record, json) };
}

export const elicitCommand: Command = {
  name: 'elicit',
  summary: 'Elicit requirements for a feature: structured blocking questions, saved per answer.',
  run,
};
