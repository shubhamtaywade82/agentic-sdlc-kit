// packages/cli/src/commands/review.ts
//
// `kit review <id> <start|collect|analyze|resolve|verify|status|verdict> [options]`.
// Drives the evidence-gated code review workflow (ADR-ECO-008 / ADR-0021).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ReviewCiEvidenceSchema,
  ReviewFindingSchema,
  type ReviewCiEvidence,
  type ReviewFinding,
} from '@agentic-sdlc-kit/contracts';
import { loadReviewRunState, reviewVerdictStatus } from '@agentic-sdlc-kit/core';
import {
  analyzeReview,
  collectReview,
  resolveReview,
  startReview,
  verifyReview,
  type ReviewTargetKind,
} from '../application/review/index.js';

const TARGET_KINDS = new Set<string>(['branch', 'uncommitted', 'staged', 'commit']);
import type { Command, CommandContext, CommandResult } from './types.js';
import { resolveDeclaredActor } from '../application/human-only.js';

function optValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1) return undefined;
  const val = argv[idx + 1];
  return val && !val.startsWith('--') ? val : undefined;
}

function fail(ctx: CommandContext, msg: string, code = 1): CommandResult {
  ctx.stderr(`kit review: ${msg}\n`);
  return { exitCode: code, message: msg };
}

function emit(ctx: CommandContext, data: unknown, isJson: boolean, summary: string): CommandResult {
  ctx.stdout(isJson ? `${JSON.stringify(data, null, 2)}\n` : `${summary}\n`);
  return { exitCode: 0 };
}

async function readFindingsFile(cwd: string, filePath: string): Promise<ReviewFinding[] | string> {
  let raw: string;
  try {
    raw = await fs.readFile(path.resolve(cwd, filePath), 'utf8');
  } catch (err) {
    return `cannot read findings file '${filePath}': ${(err as Error).message}`;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return `findings file '${filePath}' is not valid JSON`;
  }
  if (!Array.isArray(parsed)) return `findings file '${filePath}' must contain a JSON array`;
  const out: ReviewFinding[] = [];
  for (const item of parsed) {
    const res = ReviewFindingSchema.safeParse(item);
    if (!res.success) return `invalid finding in '${filePath}': ${res.error.message}`;
    out.push(res.data);
  }
  return out;
}

async function readCiEvidenceFile(cwd: string, filePath: string): Promise<ReviewCiEvidence | string> {
  let raw: string;
  try {
    raw = await fs.readFile(path.resolve(cwd, filePath), 'utf8');
  } catch (err) {
    return `cannot read CI evidence file '${filePath}': ${(err as Error).message}`;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return `CI evidence file '${filePath}' is not valid JSON`;
  }
  const res = ReviewCiEvidenceSchema.safeParse(parsed);
  if (!res.success) return `invalid CI evidence in '${filePath}': ${res.error.message}`;
  return res.data;
}

async function handleStart(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const targetArg = optValue(ctx.argv, '--target');
  if (targetArg && !TARGET_KINDS.has(targetArg)) {
    return fail(ctx, `unknown --target '${targetArg}' (expected branch|uncommitted|staged|commit)`, 2);
  }
  const filesArg = optValue(ctx.argv, '--files');
  const files = filesArg ? filesArg.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const baseRef = optValue(ctx.argv, '--base');
  const headRef = optValue(ctx.argv, '--head');
  const specPath = optValue(ctx.argv, '--spec');
  const res = await startReview({
    projectRoot: path.resolve(ctx.cwd),
    runId,
    ...(targetArg ? { target: targetArg as ReviewTargetKind } : {}),
    ...(baseRef ? { baseRef } : {}),
    ...(headRef ? { headRef } : {}),
    ...(files ? { files } : {}),
    ...(specPath ? { specPath } : {}),
    actor: resolveDeclaredActor(ctx.argv),
  });
  if (!res.ok) return fail(ctx, res.error.message);
  return emit(ctx, res.value, isJson, `Review ${runId} started (stage: ${res.value.stage}, files: ${res.value.files.length}).`);
}

async function handleCollect(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const scannersArg = optValue(ctx.argv, '--scanners');
  const scanners =
    scannersArg === 'none'
      ? []
      : scannersArg
        ? scannersArg.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
  const ciArg = optValue(ctx.argv, '--ci');
  const ciEvidence = ciArg ? await readCiEvidenceFile(ctx.cwd, ciArg) : undefined;
  if (typeof ciEvidence === 'string') return fail(ctx, ciEvidence, 2);
  const res = await collectReview({
    projectRoot: path.resolve(ctx.cwd),
    runId,
    actor: resolveDeclaredActor(ctx.argv),
    ...(scanners !== undefined ? { scanners } : {}),
    ...(ciEvidence !== undefined ? { ciEvidence } : {}),
  });
  if (!res.ok) return fail(ctx, res.error.message);
  return emit(
    ctx,
    res.value,
    isJson,
    `Collected ${res.value.state.scannerRuns.length} scanner run(s), ${res.value.state.findings.length} finding(s).`,
  );
}

async function handleAnalyze(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const file = optValue(ctx.argv, '--findings');
  const findings = file ? await readFindingsFile(ctx.cwd, file) : [];
  if (typeof findings === 'string') return fail(ctx, findings, 2);
  const res = await analyzeReview({
    projectRoot: path.resolve(ctx.cwd),
    runId,
    standardsAssessment: optValue(ctx.argv, '--standards') ?? 'Standards reviewed.',
    specificationAssessment: optValue(ctx.argv, '--spec-assessment') ?? 'No specification provided.',
    findings,
    actor: resolveDeclaredActor(ctx.argv),
  });
  if (!res.ok) return fail(ctx, res.error.message);
  return emit(ctx, res.value, isJson, `Analysis recorded for ${runId} (stage: ${res.value.stage}).`);
}

async function handleResolve(
  ctx: CommandContext,
  runId: string,
  findingId: string | undefined,
  isJson: boolean,
): Promise<CommandResult> {
  if (!findingId) return fail(ctx, 'resolve requires <finding-id>', 2);
  const isWaive = ctx.argv.includes('--waive');
  const isFixed = ctx.argv.includes('--fixed');
  if (isWaive === isFixed) return fail(ctx, 'resolve requires exactly one of --fixed or --waive', 2);
  const reason = optValue(ctx.argv, '--reason');
  if (isWaive && (!reason || reason.trim().length < 5)) {
    return fail(ctx, '--waive requires --reason "<explanation >= 5 chars>"', 2);
  }
  const res = await resolveReview({
    projectRoot: path.resolve(ctx.cwd),
    runId,
    findingId,
    disposition: isWaive ? 'waived' : 'fixed',
    ...(reason ? { waiverReason: reason } : {}),
    actor: resolveDeclaredActor(ctx.argv),
  });
  if (!res.ok) return fail(ctx, res.error.message);
  const outcome = isWaive
    ? 'waived'
    : 'fixed-pending-verify (collect and analyze again so verify can confirm the change)';
  return emit(ctx, res.value, isJson, `Finding ${findingId} marked ${outcome}.`);
}

async function handleVerify(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const res = await verifyReview(path.resolve(ctx.cwd), runId, resolveDeclaredActor(ctx.argv));
  if (!res.ok) return fail(ctx, res.error.message);
  return emit(ctx, res.value, isJson, `Review ${runId} PASSED (findings: ${res.value.findings.length}).`);
}

async function handleStatus(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const res = await loadReviewRunState(path.resolve(ctx.cwd), runId);
  if (!res.ok) return fail(ctx, res.error.message);
  return emit(ctx, res.value, isJson, `Review ${runId}: stage=${res.value.stage}, findings=${res.value.findings.length}`);
}

/** The review-status/1 payload: the kit's verdict, freshness and gate for this run. Read-only. */
async function handleVerdict(ctx: CommandContext, runId: string, isJson: boolean): Promise<CommandResult> {
  const res = await reviewVerdictStatus(path.resolve(ctx.cwd), runId);
  if (!res.ok) return fail(ctx, res.error.message);
  const v = res.value;
  const gate = v.gateOpen ? 'open' : `closed (${v.reason ?? 'no reason'})`;
  return emit(ctx, v, isJson, `Review ${runId}: verdict=${v.verdict}, freshness=${v.freshness}, gate=${gate}`);
}

function positionals(argv: readonly string[]): string[] {
  const out: string[] = [];
  const valueFlags = new Set([
    '--target',
    '--base',
    '--head',
    '--files',
    '--spec',
    '--scanners',
    '--findings',
    '--standards',
    '--spec-assessment',
    '--reason',
    '--host',
    '--ci',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (valueFlags.has(arg)) {
      i += 1;
      continue;
    }
    if (!arg.startsWith('-')) out.push(arg);
  }
  return out;
}

async function dispatchReviewAction(
  ctx: CommandContext,
  runId: string,
  sub: string,
  target: string | undefined,
  isJson: boolean,
): Promise<CommandResult> {
  if (sub === 'start') return handleStart(ctx, runId, isJson);
  if (sub === 'collect') return handleCollect(ctx, runId, isJson);
  if (sub === 'analyze') return handleAnalyze(ctx, runId, isJson);
  if (sub === 'resolve') return handleResolve(ctx, runId, target, isJson);
  if (sub === 'verify') return handleVerify(ctx, runId, isJson);
  if (sub === 'status') return handleStatus(ctx, runId, isJson);
  if (sub === 'verdict') return handleVerdict(ctx, runId, isJson);
  return fail(ctx, `unknown action '${sub}'`, 2);
}

export const reviewCommand: Command = {
  name: 'review',
  summary: 'Run evidence-gated code review: start, collect, analyze, resolve, verify, status.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }
    const isJson = ctx.argv.includes('--json');
    const [runId, action, target] = positionals(ctx.argv);
    if (!runId) return fail(ctx, 'missing <review-id>', 2);
    try {
      return await dispatchReviewAction(ctx, runId, action ?? 'status', target, isJson);
    } catch (err) {
      return fail(ctx, (err as Error).message);
    }
  },
};

function formatHelp(): string {
  return [
    'Usage: kit review <id> <start|collect|analyze|resolve|verify|status|verdict> [options]',
    '',
    'Subcommands:',
    '  start     Pin git revision and diff files (--target branch|uncommitted|staged|commit, --base <ref>, --head <ref>, --files <a,b>)',
    '  collect   Run deterministic scanners, structural checks, and code-intelligence context (--scanners <a,b|none>, --ci <file>)',
    '  analyze   Record standards/specification assessments and adjudicated findings (--findings <file>)',
    '  resolve   Resolve an open finding (<finding-id> --fixed | --waive --reason "...")',
    '  verify    Verify freshness + zero blocking findings and write JSON/Markdown report',
    '  status    Inspect persisted review run state',
    '  verdict   Report the verdict, freshness and feature-gate state as review-status/1 (--json)',
    '',
  ].join('\n');
}
