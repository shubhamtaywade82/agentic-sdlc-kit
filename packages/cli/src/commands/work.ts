// packages/cli/src/commands/work.ts
//
// `kit work route <request…> [--json] [--attach <file>]…`,
// `kit work route --hook` (ADR-0052) and `kit work readonly start|verify` (UEO-001).
//
// Report mode prints the route for a request: the work kinds with their
// evidence, verification profile, maturity, risk ceiling, recipe, skills and
// Kit tools, and limitations. `--json` prints the WorkRoute contract.
//
// `readonly start` records a content fingerprint of the working tree, and
// `readonly verify` reports what changed since that record.
//
// `--hook` is the Claude Code UserPromptSubmit contract: the host passes the
// prompt as JSON on stdin and plain stdout becomes context next to it. The
// command prints the capped brief and always exits 0; any error prints
// nothing, so a broken router never stands between the developer and the
// model. The route is advice: it authorizes nothing and starts nothing.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { formatWorkBrief } from '@agentic-sdlc-kit/core';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { routeRequest } from '../application/work/route-request.js';
import {
  formatVerifyReport,
  readonlyPassed,
  startReadonly,
  verifyReadonly,
  type VerifyReport,
} from '../application/work/readonly.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit work route <request…> [--json] [--attach <file>]…',
  '       kit work route --hook   (UserPromptSubmit hook: prompt JSON on stdin)',
  '       kit work readonly start [--json]',
  '       kit work readonly verify [--explanation <file>] [--json]',
  '       kit work repair <request…> [--json]',
  '       kit work explain <request…> [--json]',
  '       kit work repair <request…> [--json]',
  '',
  'Classifies an engineering request and prints the route: work kinds, how to verify,',
  'recipe, skills and Kit tools that apply, and what is unavailable. Read-only advice.',
].join('\n');

const STDIN_CAP = 1_000_000;
const STDIN_TIMEOUT_MS = 2000;
const ATTACH_CAP = 20_000;

export type StdinReader = () => Promise<string>;

/** Read stdin to EOF, bounded in size and time; a hook must never hang the host. */
export const readProcessStdin: StdinReader = () =>
  new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let data = '';
    const done = (): void => {
      clearTimeout(timer);
      process.stdin.removeAllListeners('data');
      process.stdin.pause();
      resolve(data);
    };
    const timer = setTimeout(done, STDIN_TIMEOUT_MS);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => {
      data += chunk;
      if (data.length > STDIN_CAP) done();
    });
    process.stdin.once('end', done);
    process.stdin.once('error', done);
  });

interface HookPayload {
  readonly prompt: string;
  readonly cwd: string | null;
}

function parseHookPayload(raw: string): HookPayload | null {
  try {
    const parsed = JSON.parse(raw) as { prompt?: unknown; cwd?: unknown };
    if (typeof parsed.prompt !== 'string') return null;
    return { prompt: parsed.prompt, cwd: typeof parsed.cwd === 'string' ? parsed.cwd : null };
  } catch {
    return null;
  }
}

async function runHook(ctx: CommandContext, readStdin: StdinReader): Promise<CommandResult> {
  try {
    const payload = parseHookPayload(await readStdin());
    // Nothing to route, or a slash command: the host already knows what to run.
    if (payload === null || payload.prompt.trim() === '' || payload.prompt.trim().startsWith('/')) {
      return { exitCode: 0 };
    }
    const route = await routeRequest({ text: payload.prompt }, payload.cwd ?? ctx.cwd);
    ctx.stdout(`${formatWorkBrief(route)}\n`);
  } catch {
    // Fail open: no brief is better than a blocked prompt.
  }
  return { exitCode: 0 };
}

interface ReportArgs {
  readonly text: string;
  readonly attachFiles: readonly string[];
  readonly json: boolean;
}

function parseReportArgs(argv: ReadonlyArray<string>): ReportArgs | string {
  const words: string[] = [];
  const attachFiles: string[] = [];
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--json') json = true;
    else if (arg === '--attach') {
      const file = argv[i + 1];
      if (file === undefined || file.startsWith('-')) return '--attach needs a file';
      attachFiles.push(file);
      i += 1;
    } else if (arg.startsWith('-')) return `unknown option ${arg}`;
    else words.push(arg);
  }
  if (words.length === 0) return 'a request is required';
  return { text: words.join(' '), attachFiles, json };
}

function formatRoute(route: WorkRoute): string {
  const lines = [
    `Work kinds: ${route.kinds.map((k) => `${k.kind} (${k.confidence}; ${k.signals.join(', ')})`).join(' | ')}`,
    `Verify by: ${route.verification}    Maturity: ${route.maturity}    Risk ceiling: ${route.posture.ceiling}    Strictness: ${route.posture.strictness}`,
    `Governed run: ${route.governedRun ?? 'none (no state machine; the recipe and verification profile apply)'}`,
    `Starting point: ${route.startingPoint.isRepo ? `branch ${route.startingPoint.branch}${route.startingPoint.dirty ? ', uncommitted changes' : ''}` : 'not a git repository'}${route.startingPoint.activeRuns.length > 0 ? `; unfinished runs ${route.startingPoint.activeRuns.join(', ')}` : ''}`,
    `Stacks: ${route.stacks.join(', ') || 'none detected'}`,
    '',
    'Recipe:',
    ...route.recipe.map((s, i) => `  ${i + 1}. ${s}`),
    '',
    'Capabilities:',
    ...(route.capabilities.length > 0
      ? route.capabilities.map((c) => `  ${c.available ? '✓' : '✗'} ${c.id} — ${c.reason}`)
      : ['  (none matched)']),
    '',
    'Advisories (never block):',
    ...route.posture.advisories.map((a) => `  - ${a}`),
    'Always refused, whatever the route:',
    ...route.posture.hardDenies.map((d) => `  - ${d}`),
    ...(route.limitations.length > 0
      ? ['', 'Limitations:', ...route.limitations.map((l) => `  - ${l}`)]
      : []),
  ];
  return `${lines.join('\n')}\n`;
}

async function readAttachments(cwd: string, files: readonly string[]): Promise<string[] | string> {
  const out: string[] = [];
  for (const file of files) {
    try {
      out.push((await fs.readFile(path.resolve(cwd, file), 'utf8')).slice(0, ATTACH_CAP));
    } catch {
      return `cannot read attachment ${file}`;
    }
  }
  return out;
}

async function runReport(ctx: CommandContext, argv: ReadonlyArray<string>): Promise<CommandResult> {
  const args = parseReportArgs(argv);
  if (typeof args === 'string') {
    ctx.stderr(`kit work route: ${args}\n${USAGE}\n`);
    return { exitCode: 2, message: args };
  }
  const attachments = await readAttachments(ctx.cwd, args.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work route: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: args.text, attachments }, ctx.cwd);
  } catch (err) {
    // An unreadable profile is refused, not routed as advisory: see projectStrictness.
    // No `message`: the entrypoint prints it to stdout, where a --json reader would find it.
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work route: ${message}\n`);
    return { exitCode: 1 };
  }
  ctx.stdout(args.json ? `${JSON.stringify(route, null, 2)}\n` : formatRoute(route));
  return { exitCode: 0 };
}

function unknownReadonlyOption(
  args: readonly string[],
  allowed: readonly string[],
): string | undefined {
  return args.find((arg) => arg.startsWith('-') && !allowed.includes(arg));
}

const EXPLANATION_CAP = 1_000_000;

type Explanation =
  { kind: 'none' } | { kind: 'text'; text: string } | { kind: 'error'; message: string };

async function readExplanation(ctx: CommandContext, args: readonly string[]): Promise<Explanation> {
  const index = args.indexOf('--explanation');
  if (index < 0) return { kind: 'none' };
  const file = args[index + 1];
  if (file === undefined || file.startsWith('-')) {
    return { kind: 'error', message: '--explanation needs a file path' };
  }
  try {
    const text = await fs.readFile(path.resolve(ctx.cwd, file), 'utf8');
    return text.length > EXPLANATION_CAP
      ? { kind: 'error', message: `explanation ${file} is too large` }
      : { kind: 'text', text };
  } catch {
    return { kind: 'error', message: `cannot read explanation ${file}` };
  }
}

function readonlyUsageError(ctx: CommandContext, detail: string): CommandResult {
  ctx.stderr(`${USAGE}\nkit work readonly: ${detail}\n`);
  return { exitCode: 2, message: detail };
}

async function startReadonlyCommand(
  ctx: CommandContext,
  args: readonly string[],
): Promise<CommandResult> {
  const bad = unknownReadonlyOption(args, ['--json']);
  if (bad !== undefined) return readonlyUsageError(ctx, `unknown option ${bad}`);
  const outcome = await startReadonly(path.resolve(ctx.cwd));
  if (!outcome.ok) {
    ctx.stderr(`kit work readonly: ${outcome.message}\n`);
    return { exitCode: 1, message: 'record failed' };
  }
  const summary = { recorded: true, files: outcome.files };
  ctx.stdout(
    args.includes('--json')
      ? `${JSON.stringify(summary, null, 2)}\n`
      : `Recorded the working tree: ${outcome.files} files.\n`,
  );
  return { exitCode: 0 };
}

async function verifyReadonlyCommand(
  ctx: CommandContext,
  args: readonly string[],
): Promise<CommandResult> {
  const bad = unknownReadonlyOption(args, ['--json', '--explanation']);
  if (bad !== undefined) return readonlyUsageError(ctx, `unknown option ${bad}`);
  const explanation = await readExplanation(ctx, args);
  if (explanation.kind === 'error') {
    ctx.stderr(`kit work readonly: ${explanation.message}\n`);
    return { exitCode: 1, message: explanation.message };
  }
  let report: VerifyReport;
  try {
    report = await verifyReadonly(
      path.resolve(ctx.cwd),
      explanation.kind === 'text' ? explanation.text : undefined,
    );
  } catch (err) {
    ctx.stderr(`kit work readonly: ${(err as Error).message}\n`);
    return { exitCode: 1, message: 'verification failed' };
  }
  ctx.stdout(
    args.includes('--json') ? `${JSON.stringify(report, null, 2)}\n` : formatVerifyReport(report),
  );
  return { exitCode: readonlyPassed(report) ? 0 : 1 };
}

async function runReadonly(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const [action, ...rest] = args;
  if (action === 'start') return startReadonlyCommand(ctx, rest);
  if (action === 'verify') return verifyReadonlyCommand(ctx, rest);
  return readonlyUsageError(ctx, 'expected `start` or `verify`');
}

const READ_ONLY_KINDS = new Set([
  'explore',
  'explain',
  'research',
  'architecture-review',
  'review',
  'incident',
]);

function formatExplain(route: WorkRoute, files: number): string {
  return `${formatRoute(route)}\nRecorded the working tree: ${files} files.\n\nProduce the explanation, then run:\n  kit work readonly verify --explanation <file>\n`;
}

function formatExplainWrite(route: WorkRoute): string {
  return `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${route.kinds[0]?.kind ?? 'unknown'}, which is not read-only.\n`;
}

async function runExplain(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work explain: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work explain: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work explain: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (READ_ONLY_KINDS.has(primary)) {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work explain: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n`
        : formatExplain(route, outcome.files),
    );
    return { exitCode: 0 };
  }
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : formatExplainWrite(route),
  );
  return { exitCode: 0 };
}

const DEFECT_REPAIR_KINDS = new Set(['fix']);

function formatRepair(route: WorkRoute, files: number): string {
  return `${formatRoute(route)}\nRecorded the working tree: ${files} files.\n\nDiagnose and repair the defect, then run:\n  kit work readonly verify --explanation <file>\n`;
}

function formatRepairWrite(route: WorkRoute): string {
  return `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${route.kinds[0]?.kind ?? 'unknown'}, which is not a defect repair.\n`;
}

async function runRepair(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work repair: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work repair: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work repair: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (DEFECT_REPAIR_KINDS.has(primary)) {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work repair: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n`
        : formatRepair(route, outcome.files),
    );
    return { exitCode: 0 };
  }
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : formatRepairWrite(route),
  );
  return { exitCode: 0 };
}

export function createWorkCommand(readStdin: StdinReader = readProcessStdin): Command {
  return {
    name: 'work',
    summary: 'Route any engineering request: work kind, recipe, verification, skills (advice).',
    async run(ctx: CommandContext): Promise<CommandResult> {
      const [sub, ...rest] = ctx.argv;
      if (sub === 'route' && rest.includes('--hook')) return runHook(ctx, readStdin);
      if (sub === 'route') return runReport(ctx, rest);
      if (sub === 'readonly') return runReadonly(ctx, rest);
      if (sub === 'repair') return runRepair(ctx, rest);
      if (sub === 'explain') return runExplain(ctx, rest);
      if (sub === '--help' || sub === '-h') {
        ctx.stdout(`${USAGE}\n`);
        return { exitCode: 0 };
      }
      ctx.stderr(`${USAGE}\n`);
      return {
        exitCode: 2,
        message: 'kit work: expected `route`, `readonly`, `explain` or `repair`',
      };
    },
  };
}

export const workCommand: Command = createWorkCommand();
