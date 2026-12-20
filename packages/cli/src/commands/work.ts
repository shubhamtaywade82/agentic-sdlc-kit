// packages/cli/src/commands/work.ts
//
// `kit work route <request…> [--json] [--attach <file>]…` and
// `kit work route --hook` (ADR-0052).
//
// Report mode prints the route for a request: the work kinds with their
// evidence, verification profile, maturity, risk ceiling, recipe, skills and
// Kit tools, and limitations. `--json` prints the WorkRoute contract.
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
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit work route <request…> [--json] [--attach <file>]…',
  '       kit work route --hook   (UserPromptSubmit hook: prompt JSON on stdin)',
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

export function createWorkCommand(readStdin: StdinReader = readProcessStdin): Command {
  return {
    name: 'work',
    summary: 'Route any engineering request: work kind, recipe, verification, skills (advice).',
    async run(ctx: CommandContext): Promise<CommandResult> {
      const [sub, ...rest] = ctx.argv;
      if (sub === 'route' && rest.includes('--hook')) return runHook(ctx, readStdin);
      if (sub === 'route') return runReport(ctx, rest);
      if (sub === '--help' || sub === '-h') {
        ctx.stdout(`${USAGE}\n`);
        return { exitCode: 0 };
      }
      ctx.stderr(`${USAGE}\n`);
      return { exitCode: 2, message: 'kit work: expected `route`' };
    },
  };
}

export const workCommand: Command = createWorkCommand();
