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
import type { OrchestrationResult } from '@agentic-sdlc-kit/core';
import type { WorkRoute, WorkContext, WorkPosture } from '@agentic-sdlc-kit/contracts';
import { routeRequest, routeAndBuildContext } from '../application/work/route-request.js';
import { orchestrateRequest } from '../application/work/orchestrate-request.js';
import {
  formatVerifyReport,
  readonlyPassed,
  startReadonly,
  type VerifyReport,
} from '../application/work/readonly.js';
import {
  READ_ONLY_KINDS,
  forgetOutcomeRoute,
  routeForOutcome,
  verifyAndRecord,
} from '../application/work/outcome.js';
import { decideOperation } from '@agentic-sdlc-kit/core';
import type { AutonomyContext, AutonomyOperation } from '@agentic-sdlc-kit/contracts/autonomy';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit work route <request…> [--json] [--attach <file>]…',
  '       kit work route --hook   (UserPromptSubmit hook: prompt JSON on stdin)',
  '       kit work readonly start [--json] [--checks]',
  '       kit work readonly verify [--explanation <file>] [--json]',
  '       kit work explain <request…> [--json]',
  '       kit work repair <request…> [--json]',
  '       kit work improve <request…> [--json]',
  '       kit work experiment <request…> [--json]',
  '       kit work feature <request…> [--json]',
  '       kit work review <request…> [--json]',
  '       kit work orchestrate <request…> [--json] [--attach <file>]…',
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

function formatContext(ctx: WorkContext): string {
  const lines = [
    `Repository: ${ctx.repositories.map((r) => r.name).join(', ')}`,
    `Branch: ${ctx.repositories[0]?.branch ?? 'unknown'}${ctx.repositories[0]?.dirty ? ' (dirty)' : ''}`,
    `Stacks: ${ctx.repositories[0]?.stacks.join(', ') || 'none detected'}`,
    `Conventions: ${ctx.repositories[0]?.conventions.join(', ') || 'none'}`,
    `Artifacts: ${ctx.existingArtifacts.length}`,
    `Standards: ${ctx.projectStandards.length}`,
    `Architecture: ${ctx.architectureContext.length}`,
    `Memory: ${ctx.relevantMemory.length}`,
    `Capabilities: ${ctx.selectedCapabilities.length}`,
    `Progress: ${ctx.currentProgress.status} (${ctx.currentProgress.tasksCompleted}/${ctx.currentProgress.tasksTotal})`,
    ...(ctx.limitations.length > 0
      ? ['', 'Limitations:', ...ctx.limitations.map((l) => `  - ${l.description}`)]
      : []),
  ];
  return lines.join('\n');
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
  let context: WorkContext;
  try {
    const result = await routeAndBuildContext({ text: args.text, attachments }, ctx.cwd);
    route = result.route;
    context = result.context;
  } catch (err) {
    // An unreadable profile or Kit config is refused, not routed at a looser strictness: see routeRequest.
    // No `message`: the entrypoint prints it to stdout, where a --json reader would find it.
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work route: ${message}\n`);
    return { exitCode: 1 };
  }
  if (args.json) {
    ctx.stdout(`${JSON.stringify(route, null, 2)}\n`);
  } else {
    ctx.stdout(`${formatRoute(route)}\n--- Work Context ---\n${formatContext(context)}\n`);
  }
  return { exitCode: 0 };
}

async function runOrchestrate(
  ctx: CommandContext,
  argv: ReadonlyArray<string>,
): Promise<CommandResult> {
  const args = parseReportArgs(argv);
  if (typeof args === 'string') {
    ctx.stderr(`kit work orchestrate: ${args}\n${USAGE}\n`);
    return { exitCode: 2, message: args };
  }
  const attachments = await readAttachments(ctx.cwd, args.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work orchestrate: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  try {
    const result = await orchestrateRequest(args.text, ctx.cwd, attachments);
    ctx.stdout(args.json ? `${JSON.stringify(result, null, 2)}\n` : formatOrchestration(result));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work orchestrate: ${message}\n`);
    return { exitCode: 1 };
  }
  return { exitCode: 0 };
}

function formatOrchestration(result: OrchestrationResult): string {
  const lines = [
    '=== Universal Work Orchestration ===',
    '',
    `Intent: ${result.intent.primary.kind} (${(result.intent.primary.confidence * 100).toFixed(0)}%)`,
    `  ${result.intent.explanation}`,
    '',
    'Context:',
    `  Repositories: ${result.context.repositories.map((r) => r.name).join(', ')}`,
    `  Stacks: ${result.context.repositories[0]?.stacks.join(', ') || 'none'}`,
    `  Artifacts: ${result.context.existingArtifacts.length}`,
    `  Standards: ${result.context.projectStandards.length}`,
    `  Capabilities: ${result.context.selectedCapabilities.length}`,
    `  Limitations: ${result.context.limitations.length}`,
    '',
    'Plan:',
    `  Tasks: ${result.plan.tasks.length}`,
    `  Vertical slices: ${result.plan.verticalSlices.length}`,
    `  Verification: ${result.plan.verification.profile}`,
    `  Risk ceiling: ${result.plan.riskCeiling}`,
    `  Approvals needed: ${result.plan.approvalRequirements.length}`,
    `  Expected artifacts: ${result.plan.expectedArtifacts.length}`,
    '',
    'Evidence:',
    `  Records: ${result.evidence.records.length}`,
    `  Verdict: ${result.evidence.verdict ?? 'pending'}`,
    `  Limitations: ${result.evidence.limitations.length}`,
    '',
    'Tasks:',
    ...result.plan.tasks.map((t, i) => `  ${i + 1}. ${t.description} (${t.kind}, ${t.status})`),
  ];
  return `${lines.join('\n')}\n`;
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
  const bad = unknownReadonlyOption(args, ['--json', '--checks']);
  if (bad !== undefined) return readonlyUsageError(ctx, `unknown option ${bad}`);
  const outcome = await startReadonly(path.resolve(ctx.cwd), process.env, {
    checks: args.includes('--checks'),
  });
  if (!outcome.ok) {
    ctx.stderr(`kit work readonly: ${outcome.message}\n`);
    return { exitCode: 1, message: 'record failed' };
  }
  const summary = {
    recorded: true,
    files: outcome.files,
    branch: outcome.workingTree.branch,
    changes: outcome.workingTree.changes,
    ...(outcome.checks !== undefined ? { checks: outcome.checks } : {}),
  };
  const count = outcome.workingTree.changes.length;
  const checksNote =
    outcome.checks === undefined
      ? ''
      : outcome.checks.failed === null
        ? `; baseline checks unavailable (${outcome.checks.limitation ?? 'unknown reason'})`
        : `; ${outcome.checks.failed.length} pre-existing failing check(s)`;
  ctx.stdout(
    args.includes('--json')
      ? `${JSON.stringify(summary, null, 2)}\n`
      : `Recorded the working tree: ${outcome.files} files on ${outcome.workingTree.branch}; ${count} existing change(s)${checksNote}.\n`,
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
    report = await verifyAndRecord(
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
    const outcome = await startReadonly(path.resolve(ctx.cwd), process.env, {
      route: routeForOutcome(route),
    });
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
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : formatExplainWrite(route),
  );
  return { exitCode: 0 };
}

const DEFECT_REPAIR_KINDS = new Set(['fix']);

function checkGovernance(posture: WorkPosture): { verdict: string; auditLine: string } {
  // No file is written by this command, and `kit fix` checks each write against its own contract.
  const op: AutonomyOperation = {
    kind: 'write',
    withinContractPaths: true,
  };
  const ctx: AutonomyContext = {
    ceiling: posture.ceiling,
    strictness: posture.strictness,
  };
  return decideOperation(op, ctx);
}

function formatRepair(
  route: WorkRoute,
  files: number,
  governance: { verdict: string; auditLine: string },
): string {
  return `${formatRoute(route)}\nRecorded the working tree: ${files} files.\nGovernance: ${governance.verdict} (${governance.auditLine})\n\nDiagnose and repair the defect, then run:\n  kit fix <BUG-ID>\n  kit work readonly verify --explanation <file>\n`;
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
    const governance = checkGovernance(route.posture);
    if (governance.verdict === 'DENY') {
      ctx.stderr(`kit work repair: governance denied: ${governance.auditLine}\n`);
      return { exitCode: 1, message: 'governance denied' };
    }
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work repair: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files }, governance }, null, 2)}\n`
        : formatRepair(route, outcome.files, governance),
    );
    return { exitCode: 0 };
  }
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : formatRepairWrite(route),
  );
  return { exitCode: 0 };
}

async function runImprove(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work improve: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work improve: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work improve: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (primary === 'refactor') {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work improve: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n`
        : `${formatRoute(route)}\nRecorded the working tree: ${outcome.files} files.\n\nProduce the improvement, then run:\n  kit work readonly verify --explanation <file>\n`,
    );
    return { exitCode: 0 };
  }
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${primary}, which is not an improvement.\n`,
  );
  return { exitCode: 0 };
}

async function runExperiment(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work experiment: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work experiment: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work experiment: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (primary === 'poc' || primary === 'spike') {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work experiment: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n`
        : `${formatRoute(route)}\nRecorded the working tree: ${outcome.files} files.\n\nProduce the experiment, then run:\n  kit work readonly verify --explanation <file>\n`,
    );
    return { exitCode: 0 };
  }
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${primary}, which is not an experiment.\n`,
  );
  return { exitCode: 0 };
}

async function runFeature(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work feature: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work feature: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work feature: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (primary === 'feature') {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work feature: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(
      parsed.json
        ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n`
        : `${formatRoute(route)}\nRecorded the working tree: ${outcome.files} files.\n\nProduce the feature, then run:\n  kit work readonly verify --explanation <file>\n`,
    );
    return { exitCode: 0 };
  }
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(
    parsed.json
      ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n`
      : `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${primary}, which is not a feature.\n`,
  );
  return { exitCode: 0 };
}

async function runReview(ctx: CommandContext, args: readonly string[]): Promise<CommandResult> {
  const parsed = parseReportArgs(args);
  if (typeof parsed === 'string') {
    ctx.stderr(`kit work review: ${parsed}\n${USAGE}\n`);
    return { exitCode: 2, message: parsed };
  }
  const attachments = await readAttachments(ctx.cwd, parsed.attachFiles);
  if (typeof attachments === 'string') {
    ctx.stderr(`kit work review: ${attachments}\n`);
    return { exitCode: 1, message: attachments };
  }
  let route: WorkRoute;
  try {
    route = await routeRequest({ text: parsed.text, attachments }, ctx.cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.stderr(`kit work review: ${message}\n`);
    return { exitCode: 1 };
  }
  const primary = route.kinds[0]?.kind ?? 'explore';
  if (primary === 'review') {
    const outcome = await startReadonly(path.resolve(ctx.cwd));
    if (!outcome.ok) {
      ctx.stderr(`kit work review: ${outcome.message}\n`);
      return { exitCode: 1, message: 'record failed' };
    }
    ctx.stdout(parsed.json ? `${JSON.stringify({ route, recorded: { files: outcome.files } }, null, 2)}\n` : `${formatRoute(route)}\nRecorded the working tree: ${outcome.files} files.\n\nProduce the review, then run:\n  kit work readonly verify --explanation <file>\n`);
    return { exitCode: 0 };
  }
  await forgetOutcomeRoute(path.resolve(ctx.cwd));
  ctx.stdout(parsed.json ? `${JSON.stringify({ route, recorded: null }, null, 2)}\n` : `${formatRoute(route)}\nreadonly start is not run: the primary kind is ${primary}, which is not a review.\n`);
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
      if (sub === 'orchestrate') return runOrchestrate(ctx, rest);
      if (sub === 'readonly') return runReadonly(ctx, rest);
      if (sub === 'repair') return runRepair(ctx, rest);
      if (sub === 'improve') return runImprove(ctx, rest);
      if (sub === 'experiment') return runExperiment(ctx, rest);
      if (sub === 'feature') return runFeature(ctx, rest);
      if (sub === 'review') return runReview(ctx, rest);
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
